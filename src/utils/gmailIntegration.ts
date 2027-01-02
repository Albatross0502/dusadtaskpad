/**
 * DUSAD TASKPAD — Phase 37 Gmail Integration (Pure Logic & Security Helpers)
 *
 * Framework-agnostic types, permission evaluation, RFC 2822 MIME builder,
 * attachment validation, search query builder, plain-text payload parser,
 * error classifier, and Email-to-Task prefill helper shared by server, UI,
 * and unit tests.
 *
 * Security invariants:
 *  - Single central company mailbox (hardikgautam.2002@gmail.com) only.
 *  - Never claim individual employee mailboxes are supported here.
 *  - Never trust raw HTML from external emails — always extract safe text.
 *  - Strip CR/LF from all email headers to prevent header injection.
 *  - Validate attachment MIME types and sizes before transmitting.
 */

import type { UserRole } from '../types/domain';
import type { TaskFormInput } from './tasks';
import { redactSensitiveFields } from './googleArchitecture';

export type GmailFolderId =
  | 'inbox'
  | 'sent'
  | 'drafts'
  | 'starred'
  | 'unread'
  | 'archived'
  | 'trash';

export type GmailFunctionKey =
  | 'read'
  | 'compose'
  | 'reply'
  | 'archiveTrash'
  | 'emailToTask';

export const GMAIL_FUNCTION_KEYS: readonly GmailFunctionKey[] = [
  'read',
  'compose',
  'reply',
  'archiveTrash',
  'emailToTask',
] as const;

export const GMAIL_FUNCTION_LABELS: Record<GmailFunctionKey, string> = {
  read: 'Read & Search',
  compose: 'Compose New',
  reply: 'Reply & Forward',
  archiveTrash: 'Archive & Trash',
  emailToTask: 'Email to Task',
};

export const GMAIL_MAX_ATTACHMENTS = 5;
export const GMAIL_MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB per file
export const GMAIL_MAX_TOTAL_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB total

export const GMAIL_ALLOWED_MIME_PREFIXES: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
];

export const GMAIL_BLOCKED_EXTENSIONS: readonly string[] = [
  '.exe',
  '.bat',
  '.cmd',
  '.com',
  '.msi',
  '.scr',
  '.js',
  '.mjs',
  '.cjs',
  '.vbs',
  '.ps1',
  '.sh',
  '.php',
  '.html',
  '.htm',
  '.svg',
];

export type DepartmentGmailPermissions = Record<GmailFunctionKey, boolean>;

export interface GmailPolicyConfig {
  enabled: boolean;
  allowedRoles: UserRole[];
  /** Explicit per-department toggles controlling which email functions each department may use. */
  departmentPermissions: Record<string, DepartmentGmailPermissions>;
}

export interface GmailAttachmentMeta {
  attachmentId: string;
  filename: string;
  mimeType: string;
  size: number;
}

export interface GmailAttachmentUpload {
  filename: string;
  mimeType: string;
  size: number;
  base64Content: string;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  snippet: string;
  unread: boolean;
  starred: boolean;
  hasAttachments: boolean;
  labels: string[];
}

export interface GmailMessageDetail extends GmailMessageSummary {
  cc: string;
  bodyText: string;
  messageIdHeader: string;
  referencesHeader: string;
  attachments: GmailAttachmentMeta[];
}

export function createEmptyDepartmentGmailPermissions(): DepartmentGmailPermissions {
  return {
    read: false,
    compose: false,
    reply: false,
    archiveTrash: false,
    emailToTask: false,
  };
}

export function createDefaultGmailPolicy(): GmailPolicyConfig {
  return {
    enabled: false,
    allowedRoles: ['super_admin', 'director'],
    departmentPermissions: {},
  };
}

/**
 * Evaluates whether a user may invoke a specific Gmail function.
 * Employees never receive unrestricted shared-mailbox access.
 */
export function canUseGmailFunction(params: {
  role: UserRole;
  departmentId?: string;
  policy: GmailPolicyConfig;
  fn: GmailFunctionKey;
}): boolean {
  if (params.role === 'super_admin') return true;
  if (!params.policy.enabled) return false;
  if (!params.policy.allowedRoles.includes(params.role)) return false;
  if (params.role === 'director') return true;

  // Non-admin roles require explicit per-department authorization for each function.
  const deptId = params.departmentId?.trim();
  if (!deptId) return false;
  const deptPerm = params.policy.departmentPermissions[deptId];
  return Boolean(deptPerm && deptPerm[params.fn]);
}

export function getEffectiveGmailPermissions(params: {
  role: UserRole;
  departmentId?: string;
  policy: GmailPolicyConfig;
}): DepartmentGmailPermissions {
  const out = createEmptyDepartmentGmailPermissions();
  for (const key of GMAIL_FUNCTION_KEYS) {
    out[key] = canUseGmailFunction({
      role: params.role,
      departmentId: params.departmentId,
      policy: params.policy,
      fn: key,
    });
  }
  return out;
}

/** Sanitizes a single email header value against CR/LF header injection. */
export function sanitizeHeaderValue(raw: string | undefined | null): string {
  return String(raw ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\u0000/g, '')
    .trim();
}

/** Sanitizes an attachment filename for Content-Disposition and MIME headers. */
export function sanitizeAttachmentFilename(raw: string): string {
  const cleaned = String(raw ?? 'attachment')
    .replace(/[\r\n"\\/:*?<>|\u0000]/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^[._]+/, '')
    .trim();
  return cleaned.slice(0, 120) || 'attachment';
}

export function isValidEmailAddressList(raw: string): boolean {
  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return false;
  const emailRegex = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
  return parts.every((part) => {
    const bracket = /<([^<>]+)>/.exec(part);
    const addr = bracket ? bracket[1].trim() : part;
    return emailRegex.test(addr);
  });
}

export function validateGmailAttachments(
  attachments: ReadonlyArray<{ filename: string; mimeType: string; size: number }>
): { ok: boolean; error?: string } {
  if (attachments.length > GMAIL_MAX_ATTACHMENTS) {
    return {
      ok: false,
      error: `Maximum ${GMAIL_MAX_ATTACHMENTS} attachments allowed per email.`,
    };
  }
  let total = 0;
  for (const att of attachments) {
    const lowerName = String(att.filename ?? '').trim().toLowerCase();
    if (GMAIL_BLOCKED_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
      return {
        ok: false,
        error: `Blocked unsafe file type for "${sanitizeAttachmentFilename(att.filename)}".`,
      };
    }
    const mime = String(att.mimeType ?? '').trim().toLowerCase();
    if (!GMAIL_ALLOWED_MIME_PREFIXES.includes(mime)) {
      return {
        ok: false,
        error: `Unsupported attachment type (${mime || 'unknown'}) for "${sanitizeAttachmentFilename(att.filename)}".`,
      };
    }
    const size = Number(att.size) || 0;
    if (size <= 0 || size > GMAIL_MAX_ATTACHMENT_BYTES) {
      return {
        ok: false,
        error: `Attachment "${sanitizeAttachmentFilename(att.filename)}" must be under 5 MB.`,
      };
    }
    total += size;
  }
  if (total > GMAIL_MAX_TOTAL_ATTACHMENT_BYTES) {
    return {
      ok: false,
      error: 'Combined attachment size exceeds the 10 MB limit.',
    };
  }
  return { ok: true };
}

function encodeBase64Url(input: string): string {
  return Buffer.from(input, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

/** Builds a safe RFC 2822 MIME message encoded in base64url for Gmail API send. */
export function buildMimeMessage(params: {
  from?: string;
  to: string;
  cc?: string;
  subject: string;
  bodyText: string;
  inReplyTo?: string;
  references?: string;
  attachments?: readonly GmailAttachmentUpload[];
}): string {
  const to = sanitizeHeaderValue(params.to);
  const cc = sanitizeHeaderValue(params.cc);
  const subject = sanitizeHeaderValue(params.subject);
  const from = sanitizeHeaderValue(params.from);
  const inReplyTo = sanitizeHeaderValue(params.inReplyTo);
  const references = sanitizeHeaderValue(params.references);

  const headers: string[] = [];
  if (from) headers.push(`From: ${from}`);
  headers.push(`To: ${to}`);
  if (cc) headers.push(`Cc: ${cc}`);
  headers.push(`Subject: =?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`);
  headers.push('MIME-Version: 1.0');
  if (inReplyTo) headers.push(`In-Reply-To: ${inReplyTo}`);
  if (references) headers.push(`References: ${references}`);

  const atts = params.attachments ?? [];
  const safeBody = String(params.bodyText ?? '').replace(/\u0000/g, '');

  if (atts.length === 0) {
    headers.push('Content-Type: text/plain; charset="UTF-8"');
    headers.push('Content-Transfer-Encoding: base64');
    const raw = `${headers.join('\r\n')}\r\n\r\n${Buffer.from(safeBody, 'utf8').toString('base64')}`;
    return encodeBase64Url(raw);
  }

  const boundary = `dusad_boundary_${Date.now().toString(16)}`;
  headers.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);

  const parts: string[] = [];
  parts.push(
    `--${boundary}\r\nContent-Type: text/plain; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n${Buffer.from(safeBody, 'utf8').toString('base64')}`
  );
  for (const att of atts) {
    const safeName = sanitizeAttachmentFilename(att.filename);
    const safeMime = sanitizeHeaderValue(att.mimeType) || 'application/octet-stream';
    const cleanB64 = String(att.base64Content ?? '').replace(/[^A-Za-z0-9+/=]/g, '');
    parts.push(
      `--${boundary}\r\nContent-Type: ${safeMime}; name="${safeName}"\r\nContent-Disposition: attachment; filename="${safeName}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${cleanB64}`
    );
  }
  parts.push(`--${boundary}--`);

  const raw = `${headers.join('\r\n')}\r\n\r\n${parts.join('\r\n')}`;
  return encodeBase64Url(raw);
}

function sanitizeSearchTerm(value: string): string {
  return value.replace(/["\r\n\u0000]/g, ' ').trim().slice(0, 120);
}

/** Builds a clean Gmail API `q` search query from folder + filter inputs. */
export function buildGmailSearchQuery(params: {
  folder: GmailFolderId;
  query?: string;
  from?: string;
  subject?: string;
  dateAfter?: string;
  dateBefore?: string;
}): string {
  const tokens: string[] = [];
  switch (params.folder) {
    case 'inbox':
      tokens.push('in:inbox');
      break;
    case 'sent':
      tokens.push('in:sent');
      break;
    case 'drafts':
      tokens.push('in:drafts');
      break;
    case 'starred':
      tokens.push('is:starred');
      break;
    case 'unread':
      tokens.push('is:unread');
      break;
    case 'archived':
      tokens.push('-in:inbox -in:sent -in:drafts -in:trash -in:spam');
      break;
    case 'trash':
      tokens.push('in:trash');
      break;
  }

  const q = sanitizeSearchTerm(params.query ?? '');
  if (q) tokens.push(q);

  const from = sanitizeSearchTerm(params.from ?? '');
  if (from) tokens.push(`from:${from}`);

  const subject = sanitizeSearchTerm(params.subject ?? '');
  if (subject) tokens.push(`subject:"${subject}"`);

  if (params.dateAfter && /^\d{4}-\d{2}-\d{2}$/.test(params.dateAfter)) {
    tokens.push(`after:${params.dateAfter.replace(/-/g, '/')}`);
  }
  if (params.dateBefore && /^\d{4}-\d{2}-\d{2}$/.test(params.dateBefore)) {
    tokens.push(`before:${params.dateBefore.replace(/-/g, '/')}`);
  }

  return tokens.join(' ');
}

/** Converts untrusted HTML email content into safe, readable plain text. */
export function stripHtmlToPlainText(html: string): string {
  return String(html ?? '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6])\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function decodeBase64UrlToUtf8(data: string | undefined): string {
  if (!data) return '';
  const padded = data.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

interface GmailPayloadNode {
  mimeType?: string;
  filename?: string;
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: GmailPayloadNode[];
}

export function extractPlainTextAndAttachments(payload?: GmailPayloadNode): {
  bodyText: string;
  attachments: GmailAttachmentMeta[];
} {
  let plain = '';
  let htmlFallback = '';
  const attachments: GmailAttachmentMeta[] = [];

  function walk(node?: GmailPayloadNode) {
    if (!node) return;
    if (node.filename && node.body?.attachmentId) {
      attachments.push({
        attachmentId: node.body.attachmentId,
        filename: sanitizeAttachmentFilename(node.filename),
        mimeType: node.mimeType || 'application/octet-stream',
        size: Number(node.body.size) || 0,
      });
      return;
    }
    if (node.mimeType === 'text/plain' && node.body?.data && !plain) {
      plain = decodeBase64UrlToUtf8(node.body.data);
    } else if (node.mimeType === 'text/html' && node.body?.data && !htmlFallback) {
      htmlFallback = decodeBase64UrlToUtf8(node.body.data);
    }
    if (Array.isArray(node.parts)) {
      for (const part of node.parts) walk(part);
    }
  }

  walk(payload);
  const bodyText = (plain || stripHtmlToPlainText(htmlFallback)).trim();
  return { bodyText, attachments };
}

export function classifyGmailApiError(status: number, rawMessage: string): {
  code: 'auth_failed' | 'quota_exceeded' | 'not_found' | 'bad_request' | 'service_error';
  message: string;
  retryable: boolean;
} {
  const safeRaw = redactSensitiveFields(rawMessage);
  if (status === 401) {
    return {
      code: 'auth_failed',
      message: 'Central Gmail authorization expired or was revoked. Super Admin should reconnect in Google Integration Center.',
      retryable: false,
    };
  }
  if (status === 403) {
    if (/quota|rateLimit|userRateLimit/i.test(safeRaw)) {
      return {
        code: 'quota_exceeded',
        message: 'Gmail API quota limit reached temporarily. Please retry shortly.',
        retryable: true,
      };
    }
    return {
      code: 'auth_failed',
      message: 'Central Gmail account does not have the required OAuth permission scope for this action.',
      retryable: false,
    };
  }
  if (status === 429) {
    return {
      code: 'quota_exceeded',
      message: 'Too many Gmail requests in a short window. Please wait a moment and retry.',
      retryable: true,
    };
  }
  if (status === 404) {
    return {
      code: 'not_found',
      message: 'That email message could not be found (it may have been deleted in Gmail).',
      retryable: false,
    };
  }
  if (status === 400) {
    return {
      code: 'bad_request',
      message: 'Gmail rejected the request format. Check recipient emails and attachments.',
      retryable: false,
    };
  }
  return {
    code: 'service_error',
    message: 'Gmail service is temporarily unavailable. TASKPAD tasks and records remain safe.',
    retryable: true,
  };
}

export function buildTaskPrefillFromEmail(params: {
  email: Pick<GmailMessageDetail, 'id' | 'subject' | 'from' | 'date' | 'bodyText'>;
  todayIso: string;
  defaultDepartmentId: string;
  defaultAssigneeId: string;
  defaultReviewerId: string;
}): TaskFormInput {
  const titleBase = params.email.subject.trim() || 'Follow up on company email';
  const title = titleBase.slice(0, 110);
  const excerpt = params.email.bodyText.slice(0, 800);
  const instructions = [
    `Source: Central Company Email (${params.email.from})`,
    `Received: ${params.email.date || params.todayIso}`,
    `Ref ID: ${params.email.id}`,
    '',
    excerpt || 'See original company email for details.',
  ].join('\n');

  return {
    title,
    instructions,
    departmentId: params.defaultDepartmentId,
    subDepartment: '',
    category: 'Other',
    taskType: 'Follow-Up',
    priority: 'Medium',
    startDate: params.todayIso,
    dueDate: params.todayIso,
    dueTime: '18:00',
    assignmentModel: 'single',
    assigneeId: params.defaultAssigneeId,
    additionalAssigneeIds: [],
    reviewerId: params.defaultReviewerId,
    approvalChain: params.defaultReviewerId ? [params.defaultReviewerId] : [],
    recurrenceFrequency: 'None',
    requiredEvidence: 'Completion note',
    attachmentMeta: null,
    notes: 'Created from central Gmail mailbox workflow.',
  };
}
