import { useState, type FormEvent } from 'react';
import { Check, Plus, RefreshCw, Search } from 'lucide-react';
import { COLOR_TOKENS, SAMPLE_SPEC_ROWS } from '../../constants/foundation';
import { validateSampleTaskTitle } from '../../utils/foundation';
import { Button } from '../ui/Button';
import { SelectInput, TextInput } from '../ui/FormField';
import { EmptyState, ErrorState, LoadingState, Surface } from '../ui/StateDisplay';

type StatePreviewMode = 'loading' | 'empty' | 'error';

export function DesignSystemSection() {
  const [sampleTitle, setSampleTitle] = useState('');
  const [sampleCategory, setSampleCategory] = useState('Daily');
  const [titleError, setTitleError] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [statePreview, setStatePreview] = useState<StatePreviewMode>('empty');
  const [buttonSaved, setButtonSaved] = useState(false);

  const filteredRows =
    categoryFilter === 'All'
      ? SAMPLE_SPEC_ROWS
      : SAMPLE_SPEC_ROWS.filter((row) => row.category === categoryFilter);

  function handleValidationSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const error = validateSampleTaskTitle(sampleTitle);
    setTitleError(error);
    if (error) {
      setSubmittedMessage(null);
      return;
    }
    setSubmittedMessage(
      `Validated "${sampleTitle.trim()}" under category ${sampleCategory}. (Specimen only — no task created in F1.)`
    );
  }

  function handleSpecimenAction() {
    setButtonSaved(true);
    window.setTimeout(() => setButtonSaved(false), 1600);
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Palette */}
      <Surface className="p-6">
        <h2 className="text-lg font-semibold text-charcoal-900">Color System</h2>
        <p className="mt-1 text-sm text-charcoal-500">
          60-30-10 discipline combining charcoal navy navigation, light workspace surfaces, muted
          forest green primary actions, and muted gold secondary highlights.
        </p>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {COLOR_TOKENS.map((token) => (
            <div key={token.variable} className="overflow-hidden rounded-lg border border-charcoal-100">
              <div
                className="flex h-16 items-end justify-between px-3 py-2 font-mono text-xs font-medium"
                style={{ backgroundColor: token.hex, color: token.textColor }}
              >
                <span>{token.hex}</span>
              </div>
              <div className="bg-white p-3">
                <p className="text-sm font-semibold text-charcoal-900">{token.name}</p>
                <p className="mt-0.5 font-mono text-[11px] text-charcoal-500">{token.variable}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-charcoal-600">{token.usage}</p>
              </div>
            </div>
          ))}
        </div>
      </Surface>

      {/* Typography & Buttons */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Surface className="p-6">
          <h2 className="text-lg font-semibold text-charcoal-900">Typography Scale</h2>
          <p className="mt-1 text-sm text-charcoal-500">
            Plus Jakarta Sans for headings, DM Sans for body copy, and JetBrains Mono for IDs and
            aligned tabular numerals.
          </p>

          <dl className="mt-6 divide-y divide-charcoal-100">
            <div className="py-3">
              <dt className="text-xs text-charcoal-500">Page Display · 24px / 600</dt>
              <dd className="mt-1 font-display text-2xl font-semibold text-charcoal-900">
                Department Performance
              </dd>
            </div>
            <div className="py-3">
              <dt className="text-xs text-charcoal-500">Section Heading · 18px / 600</dt>
              <dd className="mt-1 font-display text-lg font-semibold text-charcoal-900">
                Monthly Approval Queue
              </dd>
            </div>
            <div className="py-3">
              <dt className="text-xs text-charcoal-500">Body Copy · 14px / 400</dt>
              <dd className="mt-1 text-sm leading-relaxed text-charcoal-600">
                All figures in operational tables use tabular numerals so counts, dates, and percentages align vertically.
              </dd>
            </div>
            <div className="py-3">
              <dt className="text-xs text-charcoal-500">Tabular Data · JetBrains Mono</dt>
              <dd className="mt-1 font-mono text-sm tabular-nums text-charcoal-900">
                TASK-1042 · 2026-12-24 · 14:30 · 94.5%
              </dd>
            </div>
          </dl>
        </Surface>

        <Surface className="p-6">
          <h2 className="text-lg font-semibold text-charcoal-900">Button Hierarchy</h2>
          <p className="mt-1 text-sm text-charcoal-500">
            Reusable single-line controls with accessible focus rings and 40px minimum height.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              icon={buttonSaved ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={handleSpecimenAction}
            >
              {buttonSaved ? 'Action Confirmed' : 'Primary Action'}
            </Button>
            <Button variant="secondary" icon={<RefreshCw className="h-4 w-4" aria-hidden="true" />} onClick={handleSpecimenAction}>
              Secondary
            </Button>
            <Button variant="dark" onClick={handleSpecimenAction}>
              Charcoal Action
            </Button>
            <Button variant="ghost" onClick={handleSpecimenAction}>
              Ghost Action
            </Button>
            <Button variant="danger" onClick={handleSpecimenAction}>
              Delete
            </Button>
          </div>

          <div className="mt-6 border-t border-charcoal-100 pt-5">
            <p className="text-xs font-semibold text-charcoal-700">Interactive States</p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button variant="primary" size="sm" loading>
                Saving
              </Button>
              <Button variant="secondary" size="sm" disabled>
                Disabled
              </Button>
              <Button variant="secondary" size="sm" icon={<Search className="h-3.5 w-3.5" aria-hidden="true" />} onClick={handleSpecimenAction}>
                Compact Search
              </Button>
            </div>
          </div>
        </Surface>
      </div>

      {/* Form Validation Specimen */}
      <Surface className="p-6">
        <h2 className="text-lg font-semibold text-charcoal-900">Form Control &amp; Validation Pattern</h2>
        <p className="mt-1 text-sm text-charcoal-500">
          Test required-field validation used across upcoming F2 login, F4 task creation, and F6 employee forms.
        </p>

        <form onSubmit={handleValidationSubmit} noValidate className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3 md:items-end">
          <TextInput
            id="specimen-task-title"
            label="Sample Task Title"
            required
            value={sampleTitle}
            onChange={(e) => {
              setSampleTitle(e.target.value);
              if (titleError) setTitleError(null);
            }}
            placeholder="e.g. Prepare monthly TDS summary"
            error={titleError}
            helperText="Enter at least 5 characters."
          />
          <SelectInput
            id="specimen-task-category"
            label="Task Category"
            value={sampleCategory}
            onChange={(e) => setSampleCategory(e.target.value)}
            options={[
              { value: 'Daily', label: 'Daily' },
              { value: 'Weekly', label: 'Weekly' },
              { value: 'Monthly', label: 'Monthly' },
              { value: 'Other', label: 'Other' },
            ]}
            helperText="Separate from recurrence frequency."
          />
          <div className="md:pb-6">
            <Button type="submit" variant="primary" className="w-full md:w-auto">
              Validate Input
            </Button>
          </div>
        </form>

        {submittedMessage && (
          <p
            role="status"
            className="mt-4 rounded-lg border border-brand-green/20 bg-brand-green-soft px-4 py-3 text-sm text-brand-green-text"
          >
            {submittedMessage}
          </p>
        )}
      </Surface>

      {/* Table Pattern with Unboxed Status Metadata */}
      <Surface className="overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-charcoal-100 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-charcoal-900">Data Table Pattern (Specimen)</h2>
            <p className="mt-1 text-sm text-charcoal-500">
              Clean unboxed text status labels, tabular figures, and segmented category filtering.
            </p>
          </div>
          <div
            role="group"
            aria-label="Filter specimen tasks"
            className="inline-flex shrink-0 flex-wrap items-center gap-1 rounded-lg bg-charcoal-50 p-1"
          >
            {['All', 'Daily', 'Weekly', 'Monthly', 'Other'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-8 whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  categoryFilter === cat
                    ? 'bg-white text-charcoal-900 shadow-xs'
                    : 'text-charcoal-600 hover:text-charcoal-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-charcoal-100 bg-charcoal-50/70 text-xs font-semibold text-charcoal-600">
                <th className="px-6 py-3">Task ID</th>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-6 py-3 text-right">Due Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-charcoal-100">
              {filteredRows.map((row) => (
                <tr key={row.id} className="hover:bg-charcoal-50/50">
                  <td className="px-6 py-3.5 font-mono text-xs font-medium tabular-nums text-charcoal-700">
                    {row.id}
                  </td>
                  <td className="px-4 py-3.5 font-medium text-charcoal-900">{row.title}</td>
                  <td className="px-4 py-3.5 text-charcoal-600">{row.department}</td>
                  <td className="px-4 py-3.5 text-charcoal-600">{row.category}</td>
                  <td className="px-4 py-3.5">
                    <span
                      className={`text-xs font-semibold ${
                        row.priority === 'High'
                          ? 'text-status-danger'
                          : row.priority === 'Medium'
                            ? 'text-status-warning'
                            : 'text-charcoal-600'
                      }`}
                    >
                      {row.priority}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-xs font-medium text-charcoal-800">{row.status}</td>
                  <td className="px-6 py-3.5 text-right font-mono text-xs tabular-nums text-charcoal-600">
                    {row.dueDate}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Surface>

      {/* Reusable State Displays */}
      <Surface className="overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-charcoal-100 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-charcoal-900">Reusable View States</h2>
            <p className="mt-1 text-sm text-charcoal-500">
              Standardized loading, empty, and error states prepared for F2–F15 screens.
            </p>
          </div>
          <div
            role="group"
            aria-label="Preview view state"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-charcoal-50 p-1"
          >
            {(['loading', 'empty', 'error'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setStatePreview(mode)}
                className={`min-h-8 whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors ${
                  statePreview === mode
                    ? 'bg-white text-charcoal-900 shadow-xs'
                    : 'text-charcoal-600 hover:text-charcoal-900'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
        <div className="px-6 py-4">
          {statePreview === 'loading' && <LoadingState rows={3} />}
          {statePreview === 'empty' && (
            <EmptyState
              title="No matching tasks found"
              description="Try adjusting your active filters or create a new task once Phase F4 is built."
              actionLabel="Preview Error State"
              onAction={() => setStatePreview('error')}
            />
          )}
          {statePreview === 'error' && (
            <ErrorState
              title="Browser storage limit reached"
              description="LocalStorage cannot save additional records until old demo items are removed."
              actionLabel="Return to Empty State"
              onAction={() => setStatePreview('empty')}
            />
          )}
        </div>
      </Surface>
    </div>
  );
}
