import { useState, type FormEvent } from 'react';
import { CalendarPlus, Save, X } from 'lucide-react';
import {
  createCalendarEventApi,
  updateCalendarEventApi,
} from '../../lib/google/calendarClient';
import type { TaskRecord } from '../../types/domain';
import {
  COMPANY_DEFAULT_TIMEZONE,
  validateCalendarEventInput,
  type CalendarEventRecord,
  type CalendarRecurrence,
} from '../../utils/calendarIntegration';
import { Button } from '../ui/Button';

interface CalendarEventModalProps {
  existing?: CalendarEventRecord | null;
  defaultDate: string;
  tasks: readonly TaskRecord[];
  liveReady: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function CalendarEventModal({
  existing,
  defaultDate,
  tasks,
  liveReady,
  onClose,
  onSaved,
}: CalendarEventModalProps) {
  const initialDate = existing?.startIso.slice(0, 10) || defaultDate;
  const initialStart = existing?.startIso.includes('T') ? existing.startIso.slice(11, 16) : '10:00';
  const initialEnd = existing?.endIso.includes('T') ? existing.endIso.slice(11, 16) : '11:00';

  const [title, setTitle] = useState(existing?.title ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [date, setDate] = useState(initialDate);
  const [startTime, setStartTime] = useState(initialStart);
  const [endTime, setEndTime] = useState(initialEnd === initialStart ? '18:30' : initialEnd);
  const [allDay, setAllDay] = useState(Boolean(existing?.allDay));
  const [location, setLocation] = useState(existing?.location ?? '');
  const [meetingLink, setMeetingLink] = useState(existing?.meetingLink ?? '');
  const [attendees, setAttendees] = useState((existing?.attendees ?? []).join(', '));
  const [recurrence, setRecurrence] = useState<CalendarRecurrence>(existing?.recurrence ?? 'none');
  const [linkedTaskId, setLinkedTaskId] = useState(existing?.linkedTaskId ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isEditingGoogle = Boolean(existing && existing.source === 'google');

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const payload = {
      title: title.trim(),
      description: description.trim(),
      date,
      startTime,
      endTime,
      allDay,
      timeZone: COMPANY_DEFAULT_TIMEZONE,
      location: location.trim(),
      meetingLink: meetingLink.trim(),
      attendees: attendees.trim(),
      recurrence,
      linkedTaskId: linkedTaskId || undefined,
    };

    const valid = validateCalendarEventInput(payload);
    if (!valid.ok) {
      setError(valid.error ?? 'Check event details.');
      return;
    }

    if (!liveReady) {
      setError('Live Google Calendar OAuth credentials are not configured on the server yet.');
      return;
    }

    setSaving(true);
    const res = isEditingGoogle && existing
      ? await updateCalendarEventApi(existing.id, {
          ...payload,
          expectedEtag: existing.etag,
          expectedUpdatedAt: existing.updatedAt,
        })
      : await createCalendarEventApi(payload);
    setSaving(false);

    if (!res.ok) {
      setError(res.message ?? 'Could not save calendar event.');
      return;
    }
    onSaved(
      isEditingGoogle
        ? 'Company calendar event updated (Asia/Kolkata).'
        : 'Event created in the central company Google Calendar.'
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="calendar-event-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-sage-900/50 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-sage-400 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-sage-300 px-5 py-3.5">
          <div>
            <h3 id="calendar-event-heading" className="font-display text-base font-semibold text-sage-900">
              {isEditingGoogle ? 'Edit Calendar Event' : 'Schedule Company Event'}
            </h3>
            <p className="text-[11px] text-sage-700">
              Time Zone: <span className="font-mono font-medium">{COMPANY_DEFAULT_TIMEZONE} (IST)</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close event dialog"
            className="rounded-lg p-1.5 text-sage-700 hover:bg-sage-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-1 flex-col gap-3 overflow-y-auto p-5">
          {!liveReady && (
            <div className="rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-3 py-2 text-xs text-[#7A3B08]">
              Server Google Calendar credentials are not configured yet. Saving to Google Calendar
              activates once central OAuth credentials are added.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-status-danger/30 bg-status-danger/8 px-3 py-2 text-xs text-status-danger"
            >
              {error}
            </div>
          )}

          <label className="flex flex-col gap-1 text-xs font-medium text-sage-800">
            Event Title *
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Monthly Operations Review"
              className="h-9 rounded-lg border border-sage-400 bg-white px-3 text-xs font-normal text-sage-900 focus:border-brand-green focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs font-medium text-sage-800">
              Date *
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-9 rounded-lg border border-sage-400 bg-white px-2.5 text-xs font-normal text-sage-900 focus:border-brand-green focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-sage-800">
              Start Time
              <input
                type="time"
                disabled={allDay}
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="h-9 rounded-lg border border-sage-400 bg-white px-2.5 text-xs font-normal text-sage-900 disabled:opacity-50 focus:border-brand-green focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-sage-800">
              End Time
              <input
                type="time"
                disabled={allDay}
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="h-9 rounded-lg border border-sage-400 bg-white px-2.5 text-xs font-normal text-sage-900 disabled:opacity-50 focus:border-brand-green focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-sage-800">
              <input
                type="checkbox"
                checked={allDay}
                onChange={(e) => setAllDay(e.target.checked)}
                className="h-4 w-4 rounded border-sage-500 accent-brand-green"
              />
              <span>All-day event</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-sage-800">
              Recurrence
              <select
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value as CalendarRecurrence)}
                className="h-8 rounded-lg border border-sage-400 bg-white px-2 text-xs font-normal text-sage-900"
              >
                <option value="none">Does not repeat</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1 text-xs font-medium text-sage-800">
            Description
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Agenda, objectives, or notes..."
              className="rounded-lg border border-sage-400 bg-white p-2.5 text-xs font-normal text-sage-900 focus:border-brand-green focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-medium text-sage-800">
              Meeting Link (https://)
              <input
                type="url"
                value={meetingLink}
                onChange={(e) => setMeetingLink(e.target.value)}
                placeholder="https://meet.google.com/..."
                className="h-9 rounded-lg border border-sage-400 bg-white px-3 text-xs font-normal text-sage-900 focus:border-brand-green focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-sage-800">
              Location / Room
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Conference Room A"
                className="h-9 rounded-lg border border-sage-400 bg-white px-3 text-xs font-normal text-sage-900 focus:border-brand-green focus:outline-none"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-medium text-sage-800">
              Attendees (comma-separated emails)
              <input
                type="text"
                value={attendees}
                onChange={(e) => setAttendees(e.target.value)}
                placeholder="team@dusad.in, lead@dusad.in"
                className="h-9 rounded-lg border border-sage-400 bg-white px-3 text-xs font-normal text-sage-900 focus:border-brand-green focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-sage-800">
              Link TASKPAD Task (optional)
              <select
                value={linkedTaskId}
                onChange={(e) => setLinkedTaskId(e.target.value)}
                className="h-9 rounded-lg border border-sage-400 bg-white px-2 text-xs font-normal text-sage-900"
              >
                <option value="">None</option>
                {tasks.slice(0, 40).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.id} — {t.title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-sage-200 pt-3">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={saving}
              disabled={!liveReady}
              icon={isEditingGoogle ? <Save className="h-3.5 w-3.5" aria-hidden="true" /> : <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {isEditingGoogle ? 'Save Changes' : 'Create Event'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
