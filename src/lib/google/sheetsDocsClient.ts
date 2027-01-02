/**
 * DUSAD TASKPAD — Phase 40 Browser Client for Google Sheets & Docs Proxy Routes
 * Zero Google tokens or secrets are stored or handled in the browser.
 */

import { getInMemoryCompanyToken } from '../auth/companyAuthClient';
import type {
  DocumentSummary,
  SheetsDocsFunctionKey,
  SheetsDocsPolicyConfig,
  SpreadsheetSummary,
} from '../../utils/sheetsDocsIntegration';

export interface SheetsDocsAuditLogItem {
  id: string;
  service: 'sheets' | 'docs' | 'policy';
  eventType: string;
  resourceId?: string;
  success: boolean;
  summary: string;
  actorName: string;
  actorRole: string;
  createdAt: string;
}

export interface SheetsDocsStatusResponse {
  ok: boolean;
  configured: boolean;
  accountEmail?: string;
  missingEnvKeys?: string[];
  syncStatus?: {
    lastSyncAt: string | null;
    lastFailureAt: string | null;
    lastError: string | null;
  };
  effectivePermissions: Record<SheetsDocsFunctionKey, boolean>;
  policy?: SheetsDocsPolicyConfig;
}

function getHeaders(): Record<string, string> {
  const token = getInMemoryCompanyToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function fetchSheetsDocsStatus(): Promise<SheetsDocsStatusResponse> {
  const res = await fetch('/api/google/workspace-docs/status', { headers: getHeaders() });
  return (await res.json()) as SheetsDocsStatusResponse;
}

export async function saveSheetsDocsPolicyApi(policy: Partial<SheetsDocsPolicyConfig>) {
  const res = await fetch('/api/google/workspace-docs/policy', {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(policy),
  });
  return (await res.json()) as { ok: boolean; policy?: SheetsDocsPolicyConfig; message?: string };
}

export async function fetchSheetsDocsAuditLogs() {
  const res = await fetch('/api/google/workspace-docs/audit', { headers: getHeaders() });
  return (await res.json()) as { ok: boolean; logs?: SheetsDocsAuditLogItem[]; message?: string };
}

export async function listSpreadsheetsApi(query?: string) {
  const qs = query ? `?q=${encodeURIComponent(query)}` : '';
  const res = await fetch(`/api/google/sheets/list${qs}`, { headers: getHeaders() });
  return (await res.json()) as {
    ok: boolean;
    items?: SpreadsheetSummary[];
    syncedAt?: string;
    message?: string;
  };
}

export async function fetchSpreadsheetDetailApi(
  id: string,
  params?: { sheetName?: string; renderOption?: 'FORMATTED_VALUE' | 'FORMULA' }
) {
  const qs = new URLSearchParams();
  if (params?.sheetName) qs.set('sheet', params.sheetName);
  if (params?.renderOption) qs.set('render', params.renderOption);
  const res = await fetch(`/api/google/sheets/${encodeURIComponent(id)}?${qs.toString()}`, {
    headers: getHeaders(),
  });
  return (await res.json()) as {
    ok: boolean;
    id?: string;
    title?: string;
    tabs?: Array<{ sheetId: number; title: string; rowCount: number; columnCount: number }>;
    activeTab?: string;
    values?: string[][];
    modifiedTime?: string;
    webViewLink?: string | null;
    protected?: boolean;
    message?: string;
  };
}

export async function createSpreadsheetApi(title: string) {
  const res = await fetch('/api/google/sheets', {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ title }),
  });
  return (await res.json()) as { ok: boolean; id?: string; title?: string; message?: string };
}

export async function updateSpreadsheetRangeApi(
  id: string,
  payload: { range: string; values: string[][]; expectedModifiedTime?: string | null }
) {
  const res = await fetch(`/api/google/sheets/${encodeURIComponent(id)}/values`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify(payload),
  });
  return (await res.json()) as { ok: boolean; modifiedTime?: string; code?: string; message?: string };
}

export async function exportWorkspaceFileApi(
  service: 'sheets' | 'docs',
  id: string,
  format: 'pdf' | 'xlsx',
  fallbackName: string
): Promise<{ ok: boolean; message?: string }> {
  const token = getInMemoryCompanyToken();
  const res = await fetch(
    `/api/google/${service}/${encodeURIComponent(id)}/export?format=${format}`,
    { headers: token ? { Authorization: `Bearer ${token}` } : {} }
  );
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    return { ok: false, message: data.message ?? 'Export failed.' };
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fallbackName}.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return { ok: true };
}

export async function listDocumentsApi(query?: string) {
  const qs = query ? `?q=${encodeURIComponent(query)}` : '';
  const res = await fetch(`/api/google/docs/list${qs}`, { headers: getHeaders() });
  return (await res.json()) as {
    ok: boolean;
    items?: DocumentSummary[];
    syncedAt?: string;
    message?: string;
  };
}

export async function fetchDocumentDetailApi(id: string) {
  const res = await fetch(`/api/google/docs/${encodeURIComponent(id)}`, { headers: getHeaders() });
  return (await res.json()) as {
    ok: boolean;
    id?: string;
    title?: string;
    text?: string;
    endIndex?: number;
    modifiedTime?: string;
    webViewLink?: string | null;
    protected?: boolean;
    message?: string;
  };
}

export async function createDocumentApi(title: string) {
  const res = await fetch('/api/google/docs', {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ title }),
  });
  return (await res.json()) as { ok: boolean; id?: string; title?: string; message?: string };
}

export async function updateDocumentBodyApi(
  id: string,
  payload: { text: string; currentEndIndex: number; expectedModifiedTime?: string | null }
) {
  const res = await fetch(`/api/google/docs/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify(payload),
  });
  return (await res.json()) as { ok: boolean; modifiedTime?: string; code?: string; message?: string };
}
