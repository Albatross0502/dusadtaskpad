import { useMemo, useState } from 'react';
import {
  ExternalLink,
  Info,
  Link2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DemoDataset,
  LinkedDocumentCategory,
  LinkedDocumentRecord,
  TaskRecord,
} from '../../types/domain';
import {
  LINKED_DOCUMENT_CATEGORIES,
  filterLinkedDocuments,
  flattenTaskAttachments,
  getLinkedDocumentsList,
  isSafeHttpUrl,
  validateLinkedDocumentInput,
  type DocumentsRouteId,
  type LinkedDocumentFormInput,
} from '../../utils/documents';
import { Button } from '../ui/Button';
import { useEscapeKey } from '../ui/Modal';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { DocumentsSubNav } from './DocumentsSubNav';

interface LinkedDocumentsViewProps {
  dataset: DemoDataset;
  authorisedTasks: TaskRecord[];
  onNavigate: (routeId: DocumentsRouteId) => void;
  onOpenTask: (task: TaskRecord) => void;
  onSaveDocument: (input: LinkedDocumentFormInput, editingId?: string | null) => boolean;
  onRemoveDocument: (docId: string) => void;
}

export function LinkedDocumentsView({
  dataset,
  authorisedTasks,
  onNavigate,
  onOpenTask,
  onSaveDocument,
  onRemoveDocument,
}: LinkedDocumentsViewProps) {
  const [query, setQuery] = useState('');
  const [departmentId, setDepartmentId] = useState('All');
  const [category, setCategory] = useState<'All' | LinkedDocumentCategory>('All');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<LinkedDocumentRecord | null>(null);
  const [form, setForm] = useState<LinkedDocumentFormInput>({
    taskId: authorisedTasks[0]?.id ?? '',
    title: '',
    url: '',
    category: 'SOP / Guideline',
    note: '',
  });
  const [errors, setErrors] = useState<Partial<Record<keyof LinkedDocumentFormInput, string>>>({});
  const [confirmRemove, setConfirmRemove] = useState<LinkedDocumentRecord | null>(null);

  useEscapeKey(modalOpen || Boolean(confirmRemove), () => {
    setModalOpen(false);
    setConfirmRemove(null);
  });

  const taskMap = useMemo(
    () => new Map(authorisedTasks.map((t) => [t.id, t])),
    [authorisedTasks]
  );
  const deptMap = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );

  const allDocs = useMemo(() => {
    const allowedIds = new Set(authorisedTasks.map((t) => t.id));
    return getLinkedDocumentsList(dataset).filter((d) => allowedIds.has(d.taskId));
  }, [dataset, authorisedTasks]);

  const effectiveDepartmentId =
    departmentId === 'All' || dataset.departments.some((d) => d.id === departmentId)
      ? departmentId
      : 'All';

  const filtered = useMemo(
    () =>
      filterLinkedDocuments(allDocs, dataset, authorisedTasks, {
        query,
        departmentId: effectiveDepartmentId,
        category,
      }),
    [allDocs, dataset, authorisedTasks, query, effectiveDepartmentId, category]
  );

  const attachmentCount = useMemo(
    () =>
      flattenTaskAttachments(dataset, authorisedTasks, {
        query: '',
        departmentId: 'All',
        fileGroup: 'All',
        storageKind: 'All',
      }).length,
    [dataset, authorisedTasks]
  );

  function openCreate() {
    setEditingDoc(null);
    setErrors({});
    setForm({
      taskId: authorisedTasks[0]?.id ?? '',
      title: '',
      url: '',
      category: 'SOP / Guideline',
      note: '',
    });
    setModalOpen(true);
  }

  function openEdit(doc: LinkedDocumentRecord) {
    setEditingDoc(doc);
    setErrors({});
    setForm({
      taskId: doc.taskId,
      title: doc.title,
      url: doc.url,
      category: doc.category,
      note: doc.note ?? '',
    });
    setModalOpen(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const check = validateLinkedDocumentInput(form);
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    const ok = onSaveDocument(form, editingDoc?.id ?? null);
    if (ok) {
      setModalOpen(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            Documents
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            Linked Documents
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            Organise SOP, GST, compliance, and reference URLs associated with company tasks.
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={openCreate}
          disabled={authorisedTasks.length === 0}
        >
          Add Document Link
        </Button>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-sage-500/80 bg-sage-100 px-3.5 py-2.5 text-xs text-sage-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <p>
          <strong className="font-semibold text-sage-900">Reference links only:</strong> Sample
          entries use placeholder <span className="font-mono">example.com</span> URLs. Only{' '}
          <span className="font-mono">http://</span> and <span className="font-mono">https://</span>{' '}
          links are accepted and saved in browser LocalStorage.
        </p>
      </div>

      <DocumentsSubNav
        activeRouteId="docs-linked"
        attachmentCount={attachmentCount}
        linkedCount={allDocs.length}
        onNavigate={onNavigate}
      />

      {/* Filter Bar */}
      <Surface className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <label htmlFor="linked-docs-search" className="sr-only">
              Search linked documents
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
              aria-hidden="true"
            />
            <input
              id="linked-docs-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, URL, task ID, or note..."
              className="h-9 w-full rounded-lg border border-sage-500 bg-white pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/70 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="linked-docs-category" className="sr-only">
              Filter by document category
            </label>
            <select
              id="linked-docs-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as 'All' | LinkedDocumentCategory)}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">All Categories</option>
              {LINKED_DOCUMENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <label htmlFor="linked-docs-dept" className="sr-only">
              Filter by department
            </label>
            <select
              id="linked-docs-dept"
              value={effectiveDepartmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">All Departments</option>
              {dataset.departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Surface>

      {/* Links List */}
      <Surface className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            title={
              allDocs.length === 0
                ? 'No linked documents yet'
                : 'No matching linked documents'
            }
            description={
              allDocs.length === 0
                ? 'Add a reference URL for an SOP, sheet, or compliance document linked to a task.'
                : 'No document links match your active search or filters.'
            }
            actionLabel={allDocs.length === 0 ? 'Add Document Link' : 'Reset filters'}
            onAction={() => {
              if (allDocs.length === 0) {
                openCreate();
              } else {
                setQuery('');
                setDepartmentId('All');
                setCategory('All');
              }
            }}
          />
        ) : (
          <ul className="divide-y divide-sage-500/45">
            {filtered.map((doc) => {
              const task = taskMap.get(doc.taskId);
              const deptName = task ? deptMap.get(task.departmentId) ?? task.departmentId : '';
              return (
                <li
                  key={doc.id}
                  className="flex flex-col gap-3 p-4 transition-colors hover:bg-sage-100/50 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-dusad-green-100/80 text-dusad-green-700">
                      <Link2 className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-semibold text-dusad-green-700">{doc.category}</span>
                        <span aria-hidden="true" className="text-sage-500">
                          ·
                        </span>
                        <span className="font-mono font-semibold text-sage-800">{doc.taskId}</span>
                        {deptName && (
                          <>
                            <span aria-hidden="true" className="text-sage-500">
                              ·
                            </span>
                            <span className="text-sage-700">{deptName}</span>
                          </>
                        )}
                      </div>
                      <h3 className="mt-0.5 text-sm font-semibold text-sage-900">
                        {doc.title}
                      </h3>
                      <p className="mt-0.5 break-all font-mono text-[11px] text-sage-700">
                        {doc.url}
                      </p>
                      {doc.note && (
                        <p className="mt-1 text-xs leading-relaxed text-sage-800">{doc.note}</p>
                      )}
                      <p className="mt-1 text-[11px] text-sage-700/85">
                        Added by {doc.addedByName} · {doc.createdAt}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-11 sm:pl-0">
                    {isSafeHttpUrl(doc.url) ? (
                      <a
                        href={doc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-sage-500/80 bg-white px-3 text-xs font-medium text-sage-800 transition-colors hover:bg-sage-100 hover:text-sage-900"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        Open Link
                      </a>
                    ) : (
                      <span className="inline-flex h-9 items-center rounded-lg border border-sage-500/60 bg-sage-100 px-3 text-xs text-sage-700">
                        Invalid URL
                      </span>
                    )}
                    {task && (
                      <Button variant="secondary" size="sm" onClick={() => onOpenTask(task)}>
                        {task.id}
                      </Button>
                    )}
                    <button
                      type="button"
                      aria-label={`Edit ${doc.title}`}
                      onClick={() => openEdit(doc)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-sage-500/80 bg-white text-sage-700 transition-colors hover:bg-sage-100 hover:text-sage-900"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${doc.title}`}
                      onClick={() => setConfirmRemove(doc)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-sage-500/80 bg-white text-sage-700 transition-colors hover:border-status-danger/40 hover:bg-status-danger/8 hover:text-status-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Surface>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="linked-doc-modal-title"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <form
            onSubmit={handleSubmit}
            className="anim-modal-enter w-full max-w-lg rounded-xl border border-sage-500 bg-white shadow-xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-sage-500/60 px-5 py-4">
              <div>
                <h3
                  id="linked-doc-modal-title"
                  className="font-display text-lg font-semibold text-sage-900"
                >
                  {editingDoc ? 'Edit Document Link' : 'Add Document Link'}
                </h3>
                <p className="mt-0.5 text-xs text-sage-700">
                  Link an external SOP, sheet, or compliance reference to a task.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close document link modal"
                onClick={() => setModalOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-100 hover:text-sage-900"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col gap-3.5 p-5">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="doc-task" className="mb-1 block text-xs font-semibold text-sage-800">
                    Linked Task
                  </label>
                  <select
                    id="doc-task"
                    value={form.taskId}
                    onChange={(e) => setForm((p) => ({ ...p, taskId: e.target.value }))}
                    className="h-10 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                  >
                    {authorisedTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.id} — {t.title}
                      </option>
                    ))}
                  </select>
                  {errors.taskId && (
                    <p role="alert" className="mt-1 text-xs text-status-danger">
                      {errors.taskId}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="doc-category" className="mb-1 block text-xs font-semibold text-sage-800">
                    Category
                  </label>
                  <select
                    id="doc-category"
                    value={form.category}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        category: e.target.value as LinkedDocumentCategory,
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                  >
                    {LINKED_DOCUMENT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="doc-title" className="mb-1 block text-xs font-semibold text-sage-800">
                  Document Title
                </label>
                <input
                  id="doc-title"
                  type="text"
                  value={form.title}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, title: e.target.value }));
                    if (errors.title) setErrors((p) => ({ ...p, title: undefined }));
                  }}
                  placeholder="e.g., GSTR-1 Monthly Reconciliation Template"
                  className="h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 placeholder:text-sage-700/70 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                />
                {errors.title && (
                  <p role="alert" className="mt-1 text-xs text-status-danger">
                    {errors.title}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="doc-url" className="mb-1 block text-xs font-semibold text-sage-800">
                  Reference URL (https:// or http://)
                </label>
                <input
                  id="doc-url"
                  type="url"
                  value={form.url}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, url: e.target.value }));
                    if (errors.url) setErrors((p) => ({ ...p, url: undefined }));
                  }}
                  placeholder="https://example.com/dusad-demo/reference-doc"
                  className="h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 placeholder:text-sage-700/70 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                />
                {errors.url && (
                  <p role="alert" className="mt-1 text-xs text-status-danger">
                    {errors.url}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="doc-note" className="mb-1 block text-xs font-semibold text-sage-800">
                  Notes (Optional)
                </label>
                <textarea
                  id="doc-note"
                  rows={2}
                  value={form.note}
                  onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
                  placeholder="Brief description of what this document contains..."
                  className="w-full rounded-lg border border-sage-500 bg-white px-3 py-2 text-sm text-sage-900 placeholder:text-sage-700/70 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-sage-500/60 px-5 py-3">
              <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                {editingDoc ? 'Save Changes' : 'Add Link'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Remove Confirmation */}
      {confirmRemove && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="linked-remove-title"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <div className="anim-modal-enter w-full max-w-md rounded-xl border border-sage-500 bg-white p-6 shadow-xl">
            <h3 id="linked-remove-title" className="font-display text-lg font-semibold text-sage-900">
              Remove Document Link?
            </h3>
            <p className="mt-2 text-sm text-sage-800">
              Remove <span className="font-medium text-sage-900">{confirmRemove.title}</span> from{' '}
              {confirmRemove.taskId}? The external URL itself is not affected.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmRemove(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  onRemoveDocument(confirmRemove.id);
                  setConfirmRemove(null);
                }}
              >
                Confirm Remove
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
