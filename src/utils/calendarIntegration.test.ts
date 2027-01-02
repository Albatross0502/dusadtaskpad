import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  COMPANY_DEFAULT_TIMEZONE,
  buildCalendarEventsFromTasks,
  buildGoogleRecurrenceRule,
  buildMonthGridDates,
  buildWeekDates,
  canUseCalendarFunction,
  classifyCalendarApiError,
  createDefaultCalendarPolicy,
  filterCalendarEvents,
  getUpcomingReminders,
  hasEventSyncConflict,
  sanitizeMeetingUrl,
  validateCalendarEventInput,
} from './calendarIntegration.ts';
import type { TaskRecord } from '../types/domain';

describe('Phase 38 Google Calendar integration helpers', () => {
  it('uses Asia/Kolkata as default company timezone and enforces strict RBAC', () => {
    assert.equal(COMPANY_DEFAULT_TIMEZONE, 'Asia/Kolkata');

    const policy = createDefaultCalendarPolicy();
    assert.equal(canUseCalendarFunction({ role: 'super_admin', policy, fn: 'cancel' }), true);
    assert.equal(canUseCalendarFunction({ role: 'employee', policy, fn: 'view' }), false);

    policy.enabled = true;
    policy.allowedDepartmentIds = ['dept-ops'];
    assert.equal(canUseCalendarFunction({ role: 'department_manager', departmentId: 'dept-ops', policy, fn: 'create' }), true);
    assert.equal(canUseCalendarFunction({ role: 'department_manager', departmentId: 'dept-sales', policy, fn: 'create' }), false);
    assert.equal(canUseCalendarFunction({ role: 'employee', departmentId: 'dept-ops', policy, fn: 'view' }), true);
    assert.equal(canUseCalendarFunction({ role: 'employee', departmentId: 'dept-ops', policy, fn: 'create' }), false);
    assert.equal(canUseCalendarFunction({ role: 'employee', departmentId: 'dept-ops', policy, fn: 'cancel' }), false);
    assert.equal(canUseCalendarFunction({ role: 'reviewer', departmentId: 'dept-ops', policy, fn: 'create' }), false);
  });

  it('validates event input, recurrence rules, and strictly blocks unsafe meeting URLs', () => {
    assert.equal(sanitizeMeetingUrl('https://meet.google.com/abc-defg-hij'), 'https://meet.google.com/abc-defg-hij');
    assert.equal(sanitizeMeetingUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeMeetingUrl('http://insecure.example.com'), null);
    assert.equal(sanitizeMeetingUrl('data:text/html,xss'), null);

    assert.equal(
      validateCalendarEventInput({
        title: 'Weekly dispatch review',
        date: '2027-01-05',
        startTime: '10:00',
        endTime: '11:00',
        meetingLink: 'https://meet.google.com/xyz-uvwx-rst',
        attendees: 'ops@dusad.in, manager@dusad.in',
      }).ok,
      true
    );
    assert.equal(
      validateCalendarEventInput({
        title: 'Bad time order',
        date: '2027-01-05',
        startTime: '14:00',
        endTime: '13:00',
      }).ok,
      false
    );
    assert.equal(
      validateCalendarEventInput({
        title: 'Unsafe link',
        date: '2027-01-05',
        startTime: '10:00',
        endTime: '11:00',
        meetingLink: 'javascript:evil()',
      }).ok,
      false
    );

    assert.deepEqual(buildGoogleRecurrenceRule('weekly'), ['RRULE:FREQ=WEEKLY']);
    assert.equal(buildGoogleRecurrenceRule('none'), undefined);
  });

  it('detects sync conflicts and classifies Calendar API errors cleanly', () => {
    assert.equal(
      hasEventSyncConflict({ expectedEtag: '"v1"', remoteEtag: '"v2"' }),
      true
    );
    assert.equal(
      hasEventSyncConflict({ expectedEtag: '"v1"', remoteEtag: '"v1"' }),
      false
    );
    assert.equal(classifyCalendarApiError(409, 'Conflict').code, 'conflict');
    assert.equal(classifyCalendarApiError(401, 'Unauthorized').code, 'auth_failed');
    assert.equal(classifyCalendarApiError(429, 'Rate limit').retryable, true);
  });

  it('builds week/month grids, task deadline overlays, filters, and upcoming reminders', () => {
    const week = buildWeekDates('2027-01-06'); // Wednesday
    assert.equal(week.length, 7);
    assert.equal(week[0], '2027-01-04'); // Monday
    assert.equal(week[6], '2027-01-10'); // Sunday

    const month = buildMonthGridDates('2027-01-02');
    assert.equal(month.length, 35);
    assert.ok(month.some((c) => c.iso === '2027-01-02' && c.inMonth));

    const tasks = [
      {
        id: 'TSK-1',
        title: 'Month-end stock audit',
        instructions: 'Verify warehouse stock counts.',
        dueDate: '2027-01-03',
        dueTime: '16:00',
        departmentName: 'Warehouse',
        assignedByName: 'Director',
        status: 'In Progress',
        isRecurring: false,
      },
      {
        id: 'TSK-2',
        title: 'Completed task',
        dueDate: '2027-01-03',
        status: 'Completed',
      },
    ] as unknown as TaskRecord[];

    const overlays = buildCalendarEventsFromTasks(tasks);
    assert.equal(overlays.length, 1);
    assert.equal(overlays[0].source, 'task');
    assert.equal(overlays[0].timeZone, 'Asia/Kolkata');

    const filtered = filterCalendarEvents(overlays, { query: 'stock', source: 'task' });
    assert.equal(filtered.length, 1);

    const reminders = getUpcomingReminders(overlays, '2027-01-02', 3);
    assert.equal(reminders.length, 1);
    assert.equal(reminders[0].linkedTaskId, 'TSK-1');
  });
});
