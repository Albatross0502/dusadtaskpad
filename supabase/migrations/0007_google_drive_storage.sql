-- =============================================================================
-- DUSAD TASKPAD — Migration 0007: Google Drive File Metadata & Soft Delete
-- =============================================================================
-- Purpose : Extends public.task_attachments so Supabase stores structured file
--           metadata (Drive file ID, folder ID, predictable folder path, web
--           view link, storage provider, and soft-delete audit columns) while
--           Google Drive stores actual uploaded file bytes.
-- Safety  : Strictly additive, idempotent, non-destructive. Existing rows
--           default to storage_provider = 'supabase' and remain intact.
-- Status  : Run once in Supabase SQL Editor after migration 0006.
-- =============================================================================

ALTER TABLE public.task_attachments
  ADD COLUMN IF NOT EXISTS storage_provider TEXT NOT NULL DEFAULT 'supabase',
  ADD COLUMN IF NOT EXISTS drive_file_id TEXT,
  ADD COLUMN IF NOT EXISTS drive_folder_id TEXT,
  ADD COLUMN IF NOT EXISTS drive_folder_path TEXT,
  ADD COLUMN IF NOT EXISTS drive_web_view_link TEXT,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT;

DO $$ BEGIN
  ALTER TABLE public.task_attachments
    ADD CONSTRAINT chk_task_attachments_storage_provider
    CHECK (storage_provider IN ('supabase', 'google_drive'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.task_attachments
    ADD CONSTRAINT chk_task_attachments_drive_link_safe
    CHECK (drive_web_view_link IS NULL OR drive_web_view_link ~* '^https://');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_task_attachments_drive_file_id
  ON public.task_attachments (drive_file_id)
  WHERE drive_file_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_task_attachments_task_active
  ON public.task_attachments (task_id, uploaded_at DESC)
  WHERE deleted_at IS NULL;
