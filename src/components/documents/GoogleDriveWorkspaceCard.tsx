import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FolderTree,
  HardDrive,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  listAppManagedDriveFiles,
  trashDriveFile,
  uploadFileToDrive,
  type DriveFileSummary,
} from '../../lib/google/driveClient';
import {
  formatDriveFolderPath,
  validateDriveUploadFile,
} from '../../lib/google/driveHelpers';
import {
  getWorkspaceAccessToken,
  initWorkspaceAuthListener,
  signInGoogleWorkspaceAdmin,
  signOutGoogleWorkspace,
} from '../../lib/google/workspaceAuth';
import { isSafeHttpUrl } from '../../utils/documents';
import type { DepartmentRecord, TaskRecord } from '../../types/domain';
import { formatFileSize } from '../../utils/taskWorkspace';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Surface } from '../ui/StateDisplay';

interface GoogleDriveWorkspaceCardProps {
  tasks: TaskRecord[];
  departments: DepartmentRecord[];
  onDriveFileUploaded?: (
    taskId: string,
    uploaded: {
      fileId: string;
      name: string;
      mimeType: string;
      sizeBytes: number;
      folderId: string;
      folderPath: string;
      webViewLink?: string;
    }
  ) => void;
}

function GoogleMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
  );
}

/**
 * Phase 7 Google Drive Workspace card.
 * - Works offline as a file-validation & folder-path preview tool before sign-in.
 * - Once signed in as hardikgautam.2002@gmail.com (in-memory token only),
 *   supports real app-scoped Drive listing, multipart uploads, and soft-delete Trash.
 */
export function GoogleDriveWorkspaceCard({
  tasks,
  departments,
  onDriveFileUploaded,
}: GoogleDriveWorkspaceCardProps) {
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [files, setFiles] = useState<DriveFileSummary[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string>(tasks[0]?.id ?? '');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [confirmUploadOpen, setConfirmUploadOpen] = useState(false);
  const [trashTarget, setTrashTarget] = useState<DriveFileSummary | null>(null);

  const deptById = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of departments) map.set(d.id, d.name);
    return map;
  }, [departments]);

  const effectiveTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) ?? tasks[0] ?? null,
    [tasks, selectedTaskId]
  );

  const folderPathPreview = useMemo(
    () =>
      effectiveTask
        ? formatDriveFolderPath(
            deptById.get(effectiveTask.departmentId) ?? effectiveTask.departmentId,
            effectiveTask.id
          )
        : 'DUSAD TASKPAD/General/Task-ID',
    [deptById, effectiveTask]
  );

  const fileValidation = useMemo(
    () => (selectedFile ? validateDriveUploadFile(selectedFile) : null),
    [selectedFile]
  );

  useEffect(() => {
    return initWorkspaceAuthListener(
      (user) => setAdminUser(user),
      () => {
        setAdminUser(null);
        setFiles([]);
      }
    );
  }, []);

  const connected = Boolean(adminUser && getWorkspaceAccessToken());

  async function handleConnect() {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const { user } = await signInGoogleWorkspaceAdmin();
      setAdminUser(user);
      setNotice(`Connected Google Drive for ${user.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect Google Drive.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnect() {
    setError(null);
    setNotice(null);
    setFiles([]);
    await signOutGoogleWorkspace();
    setAdminUser(null);
  }

  async function handleRefreshFiles() {
    const token = getWorkspaceAccessToken();
    if (!token) {
      setError('Please sign in with Google first to list app-managed Drive files.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const list = await listAppManagedDriveFiles(token, 25);
      setFiles(list);
      setNotice(`Loaded ${list.length} app-managed file(s) from Google Drive.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not list Drive files.');
    } finally {
      setBusy(false);
    }
  }

  function handleFilePick(e: ChangeEvent<HTMLInputElement>) {
    setError(null);
    setNotice(null);
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
  }

  async function executeUpload() {
    setConfirmUploadOpen(false);
    const token = getWorkspaceAccessToken();
    if (!token || !selectedFile || !effectiveTask) {
      setError('Sign in with Google, pick a valid file, and choose a task first.');
      return;
    }
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const departmentName = deptById.get(effectiveTask.departmentId) ?? effectiveTask.departmentId;
      const result = await uploadFileToDrive(token, {
        file: selectedFile,
        departmentName,
        taskId: effectiveTask.id,
      });
      onDriveFileUploaded?.(effectiveTask.id, result);
      setNotice(`Uploaded "${result.name}" to ${result.folderPath}.`);
      setSelectedFile(null);
      const list = await listAppManagedDriveFiles(token, 25);
      setFiles(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Drive upload failed.');
    } finally {
      setBusy(false);
    }
  }

  async function executeTrash() {
    const target = trashTarget;
    setTrashTarget(null);
    const token = getWorkspaceAccessToken();
    if (!token || !target) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await trashDriveFile(token, target.id);
      setFiles((prev) => prev.filter((f) => f.id !== target.id));
      setNotice(`Moved "${target.name}" to Google Drive Trash (recoverable for 30 days).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not move file to Trash.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Surface className="p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <HardDrive className="h-4.5 w-4.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-sage-900">
              Google Drive Attachments (Direct Workspace)
            </h3>
            <span
              className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                connected
                  ? 'border-dusad-green-700/30 bg-dusad-green-100/70 text-dusad-green-800'
                  : 'border-sage-500/40 bg-sage-100/70 text-sage-700'
              }`}
            >
              {connected ? 'Connected' : 'Ready — awaiting sign-in'}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-sage-700">
            Least-privilege <span className="font-mono text-sage-900">drive.file</span> access:
            only files created by DUSAD TASKPAD are visible. Deleting moves files to Drive Trash
            instead of permanently removing them.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {!connected ? (
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg border border-sage-500/70 bg-white px-3 py-1.5 text-xs font-semibold text-sage-900 shadow-xs transition hover:bg-sage-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <GoogleMark />
              {busy ? 'Connecting...' : 'Sign in with Google'}
            </button>
          ) : (
            <>
              <Button
                variant="secondary"
                size="sm"
                icon={<RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />}
                onClick={() => void handleRefreshFiles()}
                disabled={busy}
              >
                Refresh Files
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => void handleDisconnect()}
                disabled={busy}
              >
                Disconnect
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Interactive pre-flight validator (works even before signing in!) */}
      <div className="mt-4 grid gap-3 rounded-lg border border-sage-500/40 bg-sage-50/70 p-3.5 md:grid-cols-[1fr_1fr_auto]">
        <div>
          <label htmlFor="drive-target-task" className="block text-[11px] font-semibold text-sage-800">
            Target Task Folder
          </label>
          <select
            id="drive-target-task"
            value={effectiveTask?.id ?? ''}
            onChange={(e) => setSelectedTaskId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-sage-500/70 bg-white px-2.5 py-1.5 text-xs text-sage-900 focus:border-dusad-green-700 focus:outline-none focus:ring-2 focus:ring-dusad-green-700/20"
          >
            {tasks.length === 0 ? (
              <option value="">No tasks available</option>
            ) : (
              tasks.slice(0, 60).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.id} — {t.title}
                </option>
              ))
            )}
          </select>
          <p className="mt-1 flex items-center gap-1 font-mono text-[10px] text-sage-700">
            <FolderTree className="h-3 w-3 shrink-0 text-dusad-green-700" aria-hidden="true" />
            <span className="truncate">{folderPathPreview}</span>
          </p>
        </div>

        <div>
          <label htmlFor="drive-preflight-file" className="block text-[11px] font-semibold text-sage-800">
            Select File (25 MiB max · PDF, images, Office, CSV, TXT)
          </label>
          <input
            id="drive-preflight-file"
            type="file"
            onChange={handleFilePick}
            className="mt-1 block w-full text-xs text-sage-800 file:mr-2.5 file:rounded-md file:border file:border-sage-500/70 file:bg-white file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-sage-900 hover:file:bg-sage-100"
          />
          {fileValidation && (
            <p
              className={`mt-1 text-[11px] font-medium ${
                fileValidation.valid ? 'text-dusad-green-800' : 'text-status-danger'
              }`}
            >
              {fileValidation.valid
                ? `Valid (${fileValidation.resolvedMimeType}) · ${formatFileSize(selectedFile?.size ?? 0)}`
                : fileValidation.error}
            </p>
          )}
        </div>

        <div className="flex items-end">
          <Button
            variant="primary"
            size="sm"
            icon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => setConfirmUploadOpen(true)}
            disabled={!connected || busy || !fileValidation?.valid || !effectiveTask}
          >
            Upload to Drive
          </Button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-lg border border-dusad-green-700/30 bg-dusad-green-100/70 px-3 py-2 text-xs text-dusad-green-800"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-lg border border-status-danger/30 bg-status-danger/8 px-3 py-2 text-xs text-status-danger"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {connected && files.length > 0 && (
        <div className="mt-4 overflow-x-auto rounded-lg border border-sage-500/45">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-sage-500/50 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                <th className="px-3.5 py-2">File Name</th>
                <th className="px-3.5 py-2">Size</th>
                <th className="px-3.5 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-500/35">
              {files.map((file) => (
                <tr key={file.id} className="hover:bg-sage-50/70">
                  <td className="px-3.5 py-2 font-medium text-sage-900">{file.name}</td>
                  <td className="px-3.5 py-2 font-mono text-sage-700">
                    {formatFileSize(file.sizeBytes)}
                  </td>
                  <td className="px-3.5 py-2 text-right">
                    <div className="inline-flex items-center gap-3">
                      {file.webViewLink && isSafeHttpUrl(file.webViewLink) && (
                        <a
                          href={file.webViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-dusad-green-700 hover:underline"
                        >
                          Open
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setTrashTarget(file)}
                        className="inline-flex items-center gap-1 font-semibold text-status-danger hover:underline"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        Trash
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {connected && (
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-sage-700">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
          Signed in as <span className="font-semibold text-sage-900">{adminUser?.email}</span> (access token in memory only).
        </p>
      )}

      <ConfirmDialog
        open={confirmUploadOpen}
        title="Upload file to Google Drive?"
        subtitle={folderPathPreview}
        description={`Upload "${selectedFile?.name ?? ''}" (${formatFileSize(selectedFile?.size ?? 0)}) into your private Google Drive folder path "${folderPathPreview}"?`}
        confirmLabel="Upload File"
        tone="primary"
        loading={busy}
        onConfirm={() => void executeUpload()}
        onClose={() => setConfirmUploadOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(trashTarget)}
        title="Move file to Google Drive Trash?"
        subtitle="Soft-delete (recoverable)"
        description={`"${trashTarget?.name ?? ''}" will be moved to Google Drive Trash. It is not permanently deleted and can be restored from Drive Trash for 30 days.`}
        confirmLabel="Move to Trash"
        tone="danger"
        loading={busy}
        onConfirm={() => void executeTrash()}
        onClose={() => setTrashTarget(null)}
      />
    </Surface>
  );
}
