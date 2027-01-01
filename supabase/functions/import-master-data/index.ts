/**
 * DUSAD TASKPAD — Supabase Edge Function Blueprint: import-master-data
 *
 * Status: AWAITING LIVE SUPABASE CREDENTIALS (Phase 7 deployment).
 * Purpose: Two-step Excel/CSV authoritative master data import:
 *   1. `preview`: parses and stores exact raw rows in `import_batches` and
 *      `import_batch_records` without rewriting names, correcting spelling,
 *      merging similar entries, or discarding duplicates. Reports inconsistencies
 *      separately.
 *   2. `commit`: commits only explicitly approved rows inside a single database
 *      transaction while recording source filename, sheet, row number, and
 *      approver metadata.
 *
 * Security design:
 *  - Verifies caller JWT and Director / Super Admin role before processing.
 *  - Enforces server-side payload size & allowed entity types.
 *  - Uses parameterized queries / Supabase client inserts (never concatenated SQL).
 *  - Restricts CORS to ALLOWED_ORIGIN (no wildcard `*` on authenticated routes).
 */

export const IMPORT_EDGE_FUNCTION_CONTRACT = {
  name: 'import-master-data',
  status: 'awaiting_supabase_credentials' as const,
  requiredServerSecrets: [
    'SUPABASE_URL',
    'SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'ALLOWED_ORIGIN',
  ],
  allowedEntityTypes: ['departments', 'employees', 'tasks', 'mixed'] as const,
  allowedSteps: ['preview', 'commit'] as const,
  preservesExactSourceValues: true,
  discardsDuplicatesAutomatically: false,
};

export interface ImportRequestPayload {
  step: (typeof IMPORT_EDGE_FUNCTION_CONTRACT.allowedSteps)[number];
  entityType: (typeof IMPORT_EDGE_FUNCTION_CONTRACT.allowedEntityTypes)[number];
  batchId?: string;
  sourceFilename: string;
  sourceSheetName?: string;
  rows?: Array<Record<string, unknown>>;
}

export function validateImportPayload(input: unknown): {
  valid: boolean;
  error?: string;
  data?: ImportRequestPayload;
} {
  if (!input || typeof input !== 'object') {
    return { valid: false, error: 'Request body must be a JSON object.' };
  }
  const body = input as Record<string, unknown>;
  const step = typeof body.step === 'string' ? body.step : '';
  const entityType = typeof body.entityType === 'string' ? body.entityType : '';
  const sourceFilename = typeof body.sourceFilename === 'string' ? body.sourceFilename : '';

  if (!IMPORT_EDGE_FUNCTION_CONTRACT.allowedSteps.includes(step as ImportRequestPayload['step'])) {
    return { valid: false, error: 'step must be preview or commit.' };
  }
  if (!IMPORT_EDGE_FUNCTION_CONTRACT.allowedEntityTypes.includes(entityType as ImportRequestPayload['entityType'])) {
    return { valid: false, error: 'Unsupported entityType.' };
  }
  if (!sourceFilename.trim()) {
    return { valid: false, error: 'sourceFilename is required for audit provenance.' };
  }
  if (step === 'commit' && (typeof body.batchId !== 'string' || !body.batchId.trim())) {
    return { valid: false, error: 'batchId is required to commit an approved import preview.' };
  }
  if (step === 'preview' && !Array.isArray(body.rows)) {
    return { valid: false, error: 'rows array is required for preview.' };
  }
  return {
    valid: true,
    data: {
      step: step as ImportRequestPayload['step'],
      entityType: entityType as ImportRequestPayload['entityType'],
      batchId: typeof body.batchId === 'string' ? body.batchId : undefined,
      sourceFilename,
      sourceSheetName: typeof body.sourceSheetName === 'string' ? body.sourceSheetName : undefined,
      rows: Array.isArray(body.rows) ? (body.rows as Array<Record<string, unknown>>) : undefined,
    },
  };
}
