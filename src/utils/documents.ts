import type {
  DemoDataset,
  LinkedDocumentCategory,
  LinkedDocumentRecord,
  TaskAttachmentRecord,
  TaskRecord,
} from '../types/domain';
import { getTaskAttachments } from './taskWorkspace';

export type DocumentsRouteId = 'docs-attachments' | 'docs-linked';

export type AttachmentFileGroup = 'All' | 'Image' | 'PDF' | 'Spreadsheet' | 'Document' | 'Other';
export type AttachmentStorageFilter =
  | 'All'
  | 'google_drive'
  | 'supabase'
  | 'localstorage'
  | 'indexeddb'
  | 'metadata';

export const LINKED_DOCUMENT_CATEGORIES: LinkedDocumentCategory[] = [
  'SOP / Guideline',
  'GST / Accounts',
  'Compliance',
  'Quality Report',
  'External Sheet',
  'Other',
];

export const DEFAULT_DEMO_LINKED_DOCUMENTS: LinkedDocumentRecord[] = [
  {
    id: 'DOC-101',
    taskId: 'TSK-101',
    title: 'GSTR-1 Reconciliation Format (Sample Reference)',
    url: 'https://example.com/dusad-demo/gstr-1-reconciliation-template',
    category: 'GST / Accounts',
    note: 'Fictional sample link demonstrating how reference URLs attach to Accounts tasks.',
    addedById: 'emp-003',
    addedByName: 'Amit Kulkarni (Demo)',
    createdAt: '2026-12-18 11:30',
  },
  {
    id: 'DOC-102',
    taskId: 'TSK-105',
    title: 'Raw Grain Moisture Testing SOP (Sample)',
    url: 'https://example.com/dusad-demo/moisture-testing-sop',
    category: 'SOP / Guideline',
    note: 'Placeholder link for Quality inspection procedure.',
    addedById: 'emp-006',
    addedByName: 'Kavita Joshi (Demo)',
    createdAt: '2026-12-19 09:45',
  },
  {
    id: 'DOC-103',
    taskId: 'TSK-115',
    title: 'Quarterly Statutory Compliance Checklist (Sample)',
    url: 'https://example.com/dusad-demo/compliance-checklist',
    category: 'Compliance',
    note: 'Example document link awaiting Director sign-off.',
    addedById: 'emp-006',
    addedByName: 'Kavita Joshi (Demo)',
    createdAt: '2026-12-20 14:10',
  },
];

export function resolveAttachmentStorageKind(
  attachment: TaskAttachmentRecord
): 'google_drive' | 'supabase' | 'localstorage' | 'indexeddb' | 'metadata' {
  if (attachment.storageKind) {
    return attachment.storageKind;
  }
  if (attachment.driveFileId) {
    return 'google_drive';
  }
  return attachment.dataUrl ? 'localstorage' : 'metadata';
}

export function classifyAttachmentGroup(
  mimeType: string,
  fileName: string
): Exclude<AttachmentFileGroup, 'All'> {
  const mime = mimeType.toLowerCase();
  const name = fileName.toLowerCase();

  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|bmp)$/.test(name)) {
    return 'Image';
  }
  if (mime === 'application/pdf' || name.endsWith('.pdf')) {
    return 'PDF';
  }
  if (
    mime.includes('spreadsheet') ||
    mime.includes('excel') ||
    mime === 'text/csv' ||
    /\.(csv|xlsx?|ods)$/.test(name)
  ) {
    return 'Spreadsheet';
  }
  if (
    mime.startsWith('text/') ||
    mime.includes('word') ||
    mime === 'application/json' ||
    /\.(txt|docx?|md|log|rtf|json)$/.test(name)
  ) {
    return 'Document';
  }
  return 'Other';
}

export interface FlattenedAttachmentItem {
  attachment: TaskAttachmentRecord;
  task: TaskRecord;
  departmentName: string;
  fileGroup: Exclude<AttachmentFileGroup, 'All'>;
  storageKind: 'google_drive' | 'supabase' | 'localstorage' | 'indexeddb' | 'metadata';
}

export interface AttachmentLibraryFilters {
  query: string;
  departmentId: string;
  fileGroup: AttachmentFileGroup;
  storageKind: AttachmentStorageFilter;
}

export function flattenTaskAttachments(
  dataset: DemoDataset,
  authorisedTasks: TaskRecord[],
  filters: AttachmentLibraryFilters
): FlattenedAttachmentItem[] {
  const deptMap = new Map(dataset.departments.map((d) => [d.id, d.name]));
  const q = filters.query.trim().toLowerCase();
  const items: FlattenedAttachmentItem[] = [];

  for (const task of authorisedTasks) {
    if (filters.departmentId !== 'All' && task.departmentId !== filters.departmentId) {
      continue;
    }
    const departmentName = deptMap.get(task.departmentId) ?? task.departmentId;
    const attachments = getTaskAttachments(task);

    for (const attachment of attachments) {
      const fileGroup = classifyAttachmentGroup(attachment.mimeType, attachment.name);
      const storageKind = resolveAttachmentStorageKind(attachment);

      if (filters.fileGroup !== 'All' && fileGroup !== filters.fileGroup) {
        continue;
      }
      if (filters.storageKind !== 'All' && storageKind !== filters.storageKind) {
        continue;
      }
      if (q) {
        const hay = `${attachment.name} ${attachment.uploadedByName} ${task.id} ${task.title} ${departmentName}`.toLowerCase();
        if (!hay.includes(q)) {
          continue;
        }
      }

      items.push({
        attachment,
        task,
        departmentName,
        fileGroup,
        storageKind,
      });
    }
  }

  return items.sort((a, b) => b.attachment.uploadedAt.localeCompare(a.attachment.uploadedAt));
}

export interface AttachmentLibrarySummary {
  totalFiles: number;
  totalBytes: number;
  googleDriveCount: number;
  supabaseCount: number;
  localStorageCount: number;
  indexedDbCount: number;
  metadataCount: number;
  tasksWithFiles: number;
}

export function summarizeAttachmentLibrary(
  items: FlattenedAttachmentItem[]
): AttachmentLibrarySummary {
  const taskIds = new Set<string>();
  let totalBytes = 0;
  let googleDriveCount = 0;
  let supabaseCount = 0;
  let localStorageCount = 0;
  let indexedDbCount = 0;
  let metadataCount = 0;

  for (const item of items) {
    taskIds.add(item.task.id);
    const bytes = item.attachment.sizeBytes;
    totalBytes += Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
    if (item.storageKind === 'google_drive') {
      googleDriveCount += 1;
    } else if (item.storageKind === 'supabase') {
      supabaseCount += 1;
    } else if (item.storageKind === 'localstorage') {
      localStorageCount += 1;
    } else if (item.storageKind === 'indexeddb') {
      indexedDbCount += 1;
    } else {
      metadataCount += 1;
    }
  }

  return {
    totalFiles: items.length,
    totalBytes,
    googleDriveCount,
    supabaseCount,
    localStorageCount,
    indexedDbCount,
    metadataCount,
    tasksWithFiles: taskIds.size,
  };
}

export interface LinkedDocumentFormInput {
  taskId: string;
  title: string;
  url: string;
  category: LinkedDocumentCategory;
  note: string;
}

export function getLinkedDocumentsList(dataset: DemoDataset): LinkedDocumentRecord[] {
  return Array.isArray(dataset.linkedDocuments)
    ? dataset.linkedDocuments
    : DEFAULT_DEMO_LINKED_DOCUMENTS;
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateLinkedDocumentInput(
  input: LinkedDocumentFormInput
): { valid: boolean; errors: Partial<Record<keyof LinkedDocumentFormInput, string>> } {
  const errors: Partial<Record<keyof LinkedDocumentFormInput, string>> = {};

  if (!input.taskId.trim()) {
    errors.taskId = 'Select a task to link this document to.';
  }
  if (input.title.trim().length < 3) {
    errors.title = 'Enter a document title (at least 3 characters).';
  }
  if (!input.url.trim()) {
    errors.url = 'Enter a valid http:// or https:// reference URL.';
  } else if (!isSafeHttpUrl(input.url)) {
    errors.url = 'Only http:// and https:// URLs are allowed.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function filterLinkedDocuments(
  documents: LinkedDocumentRecord[],
  dataset: DemoDataset,
  authorisedTasks: TaskRecord[],
  filters: {
    query: string;
    departmentId: string;
    category: 'All' | LinkedDocumentCategory;
  }
): LinkedDocumentRecord[] {
  const taskMap = new Map(authorisedTasks.map((t) => [t.id, t]));
  const deptMap = new Map(dataset.departments.map((d) => [d.id, d.name]));
  const q = filters.query.trim().toLowerCase();

  return documents
    .filter((doc) => {
      const task = taskMap.get(doc.taskId);
      if (!task) {
        return false;
      }
      if (filters.departmentId !== 'All' && task.departmentId !== filters.departmentId) {
        return false;
      }
      if (filters.category !== 'All' && doc.category !== filters.category) {
        return false;
      }
      if (q) {
        const deptName = deptMap.get(task.departmentId) ?? task.departmentId;
        const hay = `${doc.title} ${doc.url} ${doc.category} ${doc.note ?? ''} ${doc.taskId} ${task.title} ${deptName} ${doc.addedByName}`.toLowerCase();
        if (!hay.includes(q)) {
          return false;
        }
      }
      return true;
    })
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function applySaveLinkedDocument(
  dataset: DemoDataset,
  params: {
    input: LinkedDocumentFormInput;
    editingId?: string | null;
    actorId: string;
    actorName: string;
    timestamp: string;
  }
): { ok: boolean; error?: string; dataset: DemoDataset; docId?: string } {
  const check = validateLinkedDocumentInput(params.input);
  if (!check.valid) {
    const firstErr = Object.values(check.errors)[0] ?? 'Please fix validation errors.';
    return { ok: false, error: firstErr, dataset };
  }

  const task = dataset.tasks.find((t) => t.id === params.input.taskId);
  if (!task) {
    return { ok: false, error: 'Selected task not found.', dataset };
  }

  const existingList = getLinkedDocumentsList(dataset);
  const stamp = Date.now();

  if (params.editingId) {
    const target = existingList.find((d) => d.id === params.editingId);
    if (!target) {
      return { ok: false, error: 'Document link not found.', dataset };
    }
    const updated: LinkedDocumentRecord = {
      ...target,
      taskId: params.input.taskId,
      title: params.input.title.trim(),
      url: params.input.url.trim(),
      category: params.input.category,
      note: params.input.note.trim() || undefined,
    };
    return {
      ok: true,
      docId: updated.id,
      dataset: {
        ...dataset,
        linkedDocuments: existingList.map((d) => (d.id === updated.id ? updated : d)),
        activities: [
          {
            id: `ACT-${stamp}`,
            taskId: updated.taskId,
            actorId: params.actorId,
            actorName: params.actorName,
            departmentId: task.departmentId,
            action: 'Document Link Updated',
            detail: `Updated linked document "${updated.title}".`,
            timestamp: params.timestamp,
          },
          ...dataset.activities,
        ],
      },
    };
  }

  const created: LinkedDocumentRecord = {
    id: `DOC-${stamp}`,
    taskId: params.input.taskId,
    title: params.input.title.trim(),
    url: params.input.url.trim(),
    category: params.input.category,
    note: params.input.note.trim() || undefined,
    addedById: params.actorId,
    addedByName: params.actorName,
    createdAt: params.timestamp,
  };

  return {
    ok: true,
    docId: created.id,
    dataset: {
      ...dataset,
      linkedDocuments: [created, ...existingList],
      activities: [
        {
          id: `ACT-${stamp}`,
          taskId: created.taskId,
          actorId: params.actorId,
          actorName: params.actorName,
          departmentId: task.departmentId,
          action: 'Document Link Added',
          detail: `Linked "${created.title}" (${created.category}) to ${created.taskId}.`,
          timestamp: params.timestamp,
        },
        ...dataset.activities,
      ],
    },
  };
}

export function applyRemoveLinkedDocument(
  dataset: DemoDataset,
  params: {
    docId: string;
    actorId: string;
    actorName: string;
    timestamp: string;
  }
): DemoDataset {
  const existingList = getLinkedDocumentsList(dataset);
  const target = existingList.find((d) => d.id === params.docId);
  if (!target) {
    return dataset;
  }
  const task = dataset.tasks.find((t) => t.id === target.taskId);

  return {
    ...dataset,
    linkedDocuments: existingList.filter((d) => d.id !== params.docId),
    activities: [
      {
        id: `ACT-${Date.now()}`,
        taskId: target.taskId,
        actorId: params.actorId,
        actorName: params.actorName,
        departmentId: task?.departmentId,
        action: 'Document Link Removed',
        detail: `Removed linked document "${target.title}".`,
        timestamp: params.timestamp,
      },
      ...dataset.activities,
    ],
  };
}
