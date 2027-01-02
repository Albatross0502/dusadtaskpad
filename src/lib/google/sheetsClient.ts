/**
 * Real Google Sheets REST API v4 client for DUSAD TASKPAD Phase 6.
 * Always discovers actual tab names via spreadsheet metadata (never hardcodes "Sheet1").
 * Handles HTTP 401/403/404/429 cleanly with plain-language error messages.
 */

import { EMPLOYEE_REGISTER_HEADERS, formatAsiaKolkataTimestamp } from '../firebase/authAccountsHelpers';
import { planEmployeeSheetSync, type EmployeeSyncSource, type SheetSyncPlan } from './sheetsHelpers';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  primarySheetTitle: string;
  primarySheetId: number;
}

export interface SheetSyncResult {
  spreadsheetId: string;
  tabName: string;
  createdCount: number;
  updatedCount: number;
  unchangedCount: number;
  duplicateIdsInSheet: string[];
  syncedAtIst: string;
}

function authHeaders(accessToken: string): HeadersInit {
  return {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };
}

async function assertOk(res: Response, actionLabel: string): Promise<void> {
  if (res.ok) return;
  if (res.status === 401) {
    throw new Error('Google session expired. Please reconnect your Google account.');
  }
  if (res.status === 403) {
    throw new Error('Permission denied. Make sure you own or have edit access to this Google Sheet.');
  }
  if (res.status === 404) {
    throw new Error('Google Sheet not found. Verify the Spreadsheet ID and note that deleting the Sheet does not delete your website database.');
  }
  if (res.status === 429) {
    throw new Error('Google Sheets rate limit reached. Please wait a minute and click Retry.');
  }
  let detail = '';
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    detail = body.error?.message ?? '';
  } catch {
    // ignore parse error
  }
  throw new Error(`${actionLabel} failed (HTTP ${res.status})${detail ? `: ${detail}` : '.'}`);
}

export async function fetchSpreadsheetMeta(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMeta> {
  const safeId = encodeURIComponent(spreadsheetId.trim());
  const res = await fetch(
    `${SHEETS_API_BASE}/${safeId}?fields=spreadsheetId,properties.title,sheets(properties(sheetId,title))`,
    { headers: authHeaders(accessToken) }
  );
  await assertOk(res, 'Checking spreadsheet');
  const data = (await res.json()) as {
    spreadsheetId?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  };
  const firstSheet = data.sheets?.[0]?.properties;
  if (!firstSheet?.title) {
    throw new Error('No sheet tab was found inside this Google Sheet.');
  }
  return {
    spreadsheetId: data.spreadsheetId ?? spreadsheetId.trim(),
    title: data.properties?.title ?? 'Employee Register',
    primarySheetTitle: firstSheet.title,
    primarySheetId: firstSheet.sheetId ?? 0,
  };
}

export async function createPrivateEmployeeRegister(
  accessToken: string,
  title = 'DUSAD TASKPAD — Employee Register (Option A)'
): Promise<SpreadsheetMeta> {
  const tabTitle = 'Employee Register';
  const res = await fetch(SHEETS_API_BASE, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify({
      properties: {
        title,
        timeZone: 'Asia/Kolkata',
      },
      sheets: [
        {
          properties: {
            title: tabTitle,
            gridProperties: { frozenRowCount: 1, columnCount: 5, rowCount: 600 },
          },
        },
      ],
    }),
  });
  await assertOk(res, 'Creating Google Sheet');
  const created = (await res.json()) as {
    spreadsheetId: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  };
  const sheetId = created.sheets?.[0]?.properties?.sheetId ?? 0;

  // Write Option A validated header row (zero password column)
  const headerRange = encodeURIComponent(`'${tabTitle}'!A1:E1`);
  const hdrRes = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(created.spreadsheetId)}/values/${headerRange}?valueInputOption=RAW`,
    {
      method: 'PUT',
      headers: authHeaders(accessToken),
      body: JSON.stringify({
        range: `'${tabTitle}'!A1:E1`,
        majorDimension: 'ROWS',
        values: [[...EMPLOYEE_REGISTER_HEADERS]],
      }),
    }
  );
  await assertOk(hdrRes, 'Writing register headers');

  return {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title ?? title,
    primarySheetTitle: tabTitle,
    primarySheetId: sheetId,
  };
}

export async function readRegisterRows(
  accessToken: string,
  spreadsheetId: string,
  tabName: string
): Promise<string[][]> {
  const range = encodeURIComponent(`'${tabName.replace(/'/g, "''")}'!A1:E1000`);
  const res = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId.trim())}/values/${range}`,
    { headers: authHeaders(accessToken) }
  );
  await assertOk(res, 'Reading register rows');
  const data = (await res.json()) as { values?: string[][] };
  return data.values ?? [];
}

export async function previewEmployeeSheetSync(
  accessToken: string,
  spreadsheetId: string,
  employees: EmployeeSyncSource[]
): Promise<{ meta: SpreadsheetMeta; plan: SheetSyncPlan }> {
  const meta = await fetchSpreadsheetMeta(accessToken, spreadsheetId);
  const existingRows = await readRegisterRows(accessToken, meta.spreadsheetId, meta.primarySheetTitle);
  const plan = planEmployeeSheetSync(existingRows, employees, new Date());
  return { meta, plan };
}

export async function syncEmployeesToRegister(
  accessToken: string,
  spreadsheetId: string,
  employees: EmployeeSyncSource[]
): Promise<SheetSyncResult> {
  const now = new Date();
  const meta = await fetchSpreadsheetMeta(accessToken, spreadsheetId);
  const escapedTab = meta.primarySheetTitle.replace(/'/g, "''");
  const existingRows = await readRegisterRows(accessToken, meta.spreadsheetId, meta.primarySheetTitle);

  if (existingRows.length === 0) {
    const hdrRange = encodeURIComponent(`'${escapedTab}'!A1:E1`);
    const hdrRes = await fetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(meta.spreadsheetId)}/values/${hdrRange}?valueInputOption=RAW`,
      {
        method: 'PUT',
        headers: authHeaders(accessToken),
        body: JSON.stringify({
          range: `'${escapedTab}'!A1:E1`,
          majorDimension: 'ROWS',
          values: [[...EMPLOYEE_REGISTER_HEADERS]],
        }),
      }
    );
    await assertOk(hdrRes, 'Initializing register headers');
  }

  const plan = planEmployeeSheetSync(existingRows, employees, now);
  if (!plan.headerValid) {
    throw new Error(plan.headerError ?? 'Spreadsheet columns do not match the approved Option A layout.');
  }

  if (plan.updates.length > 0) {
    const batchRes = await fetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(meta.spreadsheetId)}/values:batchUpdate`,
      {
        method: 'POST',
        headers: authHeaders(accessToken),
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data: plan.updates.map((u) => ({
            range: `'${escapedTab}'!A${u.rowNumber}:E${u.rowNumber}`,
            majorDimension: 'ROWS',
            values: [u.values],
          })),
        }),
      }
    );
    await assertOk(batchRes, 'Updating employee rows');
  }

  if (plan.appends.length > 0) {
    const appendRange = encodeURIComponent(`'${escapedTab}'!A:E`);
    const appendRes = await fetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(meta.spreadsheetId)}/values/${appendRange}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      {
        method: 'POST',
        headers: authHeaders(accessToken),
        body: JSON.stringify({
          majorDimension: 'ROWS',
          values: plan.appends.map((a) => a.values),
        }),
      }
    );
    await assertOk(appendRes, 'Adding new employee rows');
  }

  return {
    spreadsheetId: meta.spreadsheetId,
    tabName: meta.primarySheetTitle,
    createdCount: plan.appends.length,
    updatedCount: plan.updates.length,
    unchangedCount: plan.unchangedCount,
    duplicateIdsInSheet: plan.duplicateIdsInSheet,
    syncedAtIst: formatAsiaKolkataTimestamp(now),
  };
}
