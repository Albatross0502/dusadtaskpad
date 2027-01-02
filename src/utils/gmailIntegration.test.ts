import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildGmailSearchQuery,
  buildMimeMessage,
  buildTaskPrefillFromEmail,
  canUseGmailFunction,
  classifyGmailApiError,
  createDefaultGmailPolicy,
  decodeBase64UrlToUtf8,
  extractPlainTextAndAttachments,
  isValidEmailAddressList,
  sanitizeHeaderValue,
  stripHtmlToPlainText,
  validateGmailAttachments,
} from './gmailIntegration.ts';

describe('Phase 37 Gmail integration pure helpers', () => {
  it('enforces strict role and per-department Gmail function permissions', () => {
    const policy = createDefaultGmailPolicy();
    // Super Admin always allowed even when disabled
    assert.equal(canUseGmailFunction({ role: 'super_admin', policy, fn: 'compose' }), true);
    // Disabled policy blocks Director and Employees
    assert.equal(canUseGmailFunction({ role: 'director', policy, fn: 'read' }), false);
    assert.equal(canUseGmailFunction({ role: 'employee', departmentId: 'dept-ops', policy, fn: 'read' }), false);

    // Enable module for Ops department read + emailToTask ONLY
    policy.enabled = true;
    policy.allowedRoles = ['super_admin', 'director', 'department_manager', 'employee'];
    policy.departmentPermissions['dept-ops'] = {
      read: true,
      compose: false,
      reply: false,
      archiveTrash: false,
      emailToTask: true,
    };
    assert.equal(canUseGmailFunction({ role: 'director', policy, fn: 'archiveTrash' }), true);
    assert.equal(canUseGmailFunction({ role: 'employee', departmentId: 'dept-ops', policy, fn: 'read' }), true);
    assert.equal(canUseGmailFunction({ role: 'employee', departmentId: 'dept-ops', policy, fn: 'emailToTask' }), true);
    assert.equal(canUseGmailFunction({ role: 'employee', departmentId: 'dept-ops', policy, fn: 'compose' }), false);
    assert.equal(canUseGmailFunction({ role: 'employee', departmentId: 'dept-sales', policy, fn: 'read' }), false);
    assert.equal(canUseGmailFunction({ role: 'employee', policy, fn: 'read' }), false);
  });

  it('validates email address lists and blocks header CRLF injection', () => {
    assert.equal(isValidEmailAddressList('vendor@example.com'), true);
    assert.equal(isValidEmailAddressList('Accounts <a@b.co>, c@d.in'), true);
    assert.equal(isValidEmailAddressList('bad-address'), false);
    assert.equal(isValidEmailAddressList('a@b.com\r\nBcc: evil@attacker.com'), false);

    assert.equal(sanitizeHeaderValue('Hello\r\nBcc: evil@x.com'), 'Hello Bcc: evil@x.com');
    const encoded = buildMimeMessage({
      to: 'vendor@example.com\r\nBcc: injected@evil.com',
      subject: 'Invoice\r\nX-Evil: 1',
      bodyText: 'Hello team',
    });
    const decoded = decodeBase64UrlToUtf8(encoded);
    assert.equal(decoded.includes('\r\nBcc:'), false);
    assert.equal(decoded.includes('\r\nX-Evil:'), false);
  });

  it('validates attachment MIME types, blocked extensions, and size limits', () => {
    assert.equal(
      validateGmailAttachments([{ filename: 'quote.pdf', mimeType: 'application/pdf', size: 1024 }]).ok,
      true
    );
    assert.equal(
      validateGmailAttachments([{ filename: 'payload.exe', mimeType: 'application/octet-stream', size: 100 }]).ok,
      false
    );
    assert.equal(
      validateGmailAttachments([{ filename: 'huge.pdf', mimeType: 'application/pdf', size: 6 * 1024 * 1024 }]).ok,
      false
    );
    assert.equal(
      validateGmailAttachments([{ filename: 'xss.svg', mimeType: 'image/svg+xml', size: 120 }]).ok,
      false
    );
    assert.equal(
      validateGmailAttachments([
        { filename: 'a.pdf', mimeType: 'application/pdf', size: 4 * 1024 * 1024 },
        { filename: 'b.pdf', mimeType: 'application/pdf', size: 4 * 1024 * 1024 },
        { filename: 'c.pdf', mimeType: 'application/pdf', size: 4 * 1024 * 1024 },
      ]).ok,
      false
    );
  });

  it('builds sanitized Gmail search queries across folders and filters', () => {
    assert.equal(
      buildGmailSearchQuery({
        folder: 'inbox',
        query: 'invoice',
        from: 'vendor@example.com',
        subject: 'PO 123',
        dateAfter: '2027-01-01',
        dateBefore: '2027-01-31',
      }),
      'in:inbox invoice from:vendor@example.com subject:"PO 123" after:2027/01/01 before:2027/01/31'
    );
    assert.equal(buildGmailSearchQuery({ folder: 'unread' }), 'is:unread');
    assert.equal(buildGmailSearchQuery({ folder: 'starred' }), 'is:starred');
    assert.equal(buildGmailSearchQuery({ folder: 'archived' }), '-in:inbox -in:sent -in:drafts -in:trash -in:spam');
  });

  it('extracts safe plain text and strips script/style tags from HTML payloads', () => {
    const safe = stripHtmlToPlainText('<script>alert(1)</script><p>Hello <b>Team</b> &amp; Partners</p>');
    assert.equal(safe.includes('alert(1)'), false);
    assert.equal(safe.includes('Hello  Team  & Partners') || safe.includes('Hello Team & Partners'), true);

    const htmlB64 = Buffer.from('<p>Urgent delivery</p>', 'utf8').toString('base64url');
    const extracted = extractPlainTextAndAttachments({
      mimeType: 'multipart/mixed',
      parts: [
        { mimeType: 'text/html', body: { data: htmlB64 } },
        { filename: '../../evil.pdf', mimeType: 'application/pdf', body: { attachmentId: 'att-1', size: 2048 } },
      ],
    });
    assert.equal(extracted.bodyText, 'Urgent delivery');
    assert.equal(extracted.attachments.length, 1);
    assert.equal(extracted.attachments[0].filename, 'evil.pdf');
  });

  it('classifies Gmail API errors and builds task prefills cleanly', () => {
    assert.equal(classifyGmailApiError(401, 'Invalid Credentials').code, 'auth_failed');
    assert.equal(classifyGmailApiError(403, 'quotaExceeded').retryable, true);
    assert.equal(classifyGmailApiError(429, 'rate limit').code, 'quota_exceeded');
    assert.equal(classifyGmailApiError(404, 'Not found').code, 'not_found');

    const prefill = buildTaskPrefillFromEmail({
      email: {
        id: 'MSG-99',
        subject: 'Grain dispatch schedule',
        from: 'ops@vendor.com',
        date: '2027-01-02',
        bodyText: 'Please confirm truck arrival by 5 PM.',
      },
      todayIso: '2027-01-02',
      defaultDepartmentId: 'dept-ops',
      defaultAssigneeId: 'emp-1',
      defaultReviewerId: 'emp-2',
    });
    assert.equal(prefill.title, 'Grain dispatch schedule');
    assert.equal(prefill.departmentId, 'dept-ops');
    assert.ok(prefill.instructions.includes('MSG-99'));
  });
});
