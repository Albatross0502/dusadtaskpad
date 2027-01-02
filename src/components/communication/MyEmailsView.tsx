import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  CheckSquare,
  Download,
  FileText,
  Forward,
  Inbox,
  Mail,
  MailOpen,
  Paperclip,
  PenSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import { getInMemoryCompanyToken, hasLiveAdminAuth } from '../../lib/auth/companyAuthClient';
import {
  downloadGmailAttachmentBlob,
  fetchGmailAuditLogs,
  fetchGmailMessages,
  fetchGmailStatus,
  fetchGmailThread,
  modifyGmailApi,
  recordEmailToTaskApi,
  type GmailAuditLogItem,
  type GmailStatusResponse,
} from '../../lib/google/gmailClient';
import type { DemoDataset, DemoUser } from '../../types/domain';
import type { TaskFormInput } from '../../utils/tasks';
import {
  buildTaskPrefillFromEmail,
  createDefaultGmailPolicy,
  type GmailFolderId,
  type GmailMessageDetail,
  type GmailMessageSummary,
} from '../../utils/gmailIntegration';
import { CENTRAL_COMPANY_GOOGLE_EMAIL } from '../../utils/googleArchitecture';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Surface } from '../ui/StateDisplay';
import { EmailComposeModal, type EmailComposeInitial } from './EmailComposeModal';
import { EmailPermissionsPanel } from './EmailPermissionsPanel';

interface MyEmailsViewProps {
  dataset: DemoDataset;
  currentUser: DemoUser;
  todayIso: string;
  onCreateTaskFromEmail: (prefill: TaskFormInput) => void;
}

const FOLDERS: Array<{ id: GmailFolderId; label: string; icon: typeof Inbox }> = [
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'sent', label: 'Sent', icon: Send },
  { id: 'drafts', label: 'Drafts', icon: FileText },
  { id: 'starred', label: 'Starred', icon: Star },
  { id: 'unread', label: 'Unread', icon: Mail },
  { id: 'archived', label: 'Archived', icon: Archive },
  { id: 'trash', label: 'Trash', icon: Trash2 },
];

export function MyEmailsView({
  dataset,
  currentUser,
  todayIso,
  onCreateTaskFromEmail,
}: MyEmailsViewProps) {
  const isAdminViewer = currentUser.role === 'super_admin' || currentUser.role === 'director';
  const isSuperAdmin = currentUser.role === 'super_admin';
  const liveAuth = hasLiveAdminAuth() || Boolean(getInMemoryCompanyToken());

  const [status, setStatus] = useState<GmailStatusResponse | null>(null);
  const [folder, setFolder] = useState<GmailFolderId>('inbox');
  const [query, setQuery] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterSubject, setFilterSubject] = useState('');
  const [dateAfter, setDateAfter] = useState('');
  const [dateBefore, setDateBefore] = useState('');

  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [thread, setThread] = useState<GmailMessageDetail[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [composeInitial, setComposeInitial] = useState<EmailComposeInitial | null>(null);
  const [showPermissions, setShowPermissions] = useState(false);
  const [auditLogs, setAuditLogs] = useState<GmailAuditLogItem[]>([]);
  const [trashTargetId, setTrashTargetId] = useState<string | null>(null);

  const effectivePerms = status?.permissions ?? {
    read: isSuperAdmin,
    compose: isSuperAdmin,
    reply: isSuperAdmin,
    archiveTrash: isSuperAdmin,
    emailToTask: isSuperAdmin,
  };
  const backendReady = Boolean(status?.backendReady);
  const accountEmail = status?.accountEmail ?? CENTRAL_COMPANY_GOOGLE_EMAIL;
  const missingEnvKeys = status?.missingEnvKeys ?? [
    'GOOGLE_OAUTH_CLIENT_ID',
    'GOOGLE_OAUTH_CLIENT_SECRET',
    'GOOGLE_OAUTH_REFRESH_TOKEN',
  ];

  const loadStatusAndAudit = useCallback(async () => {
    if (!liveAuth) return;
    const st = await fetchGmailStatus();
    if (st) setStatus(st);
    if (isAdminViewer) {
      const logs = await fetchGmailAuditLogs();
      setAuditLogs(logs);
    }
  }, [isAdminViewer, liveAuth]);

  const loadMessages = useCallback(
    async (targetFolder = folder) => {
      if (!liveAuth || !backendReady) return;
      setLoadingList(true);
      setListError(null);
      const res = await fetchGmailMessages({
        folder: targetFolder,
        query: query.trim() || undefined,
        from: filterFrom.trim() || undefined,
        subject: filterSubject.trim() || undefined,
        dateAfter: dateAfter || undefined,
        dateBefore: dateBefore || undefined,
      });
      setLoadingList(false);
      if (!res.ok) {
        setListError(res.message ?? 'Could not load company emails.');
        setMessages([]);
        return;
      }
      setMessages(res.messages);
    },
    [backendReady, dateAfter, dateBefore, filterFrom, filterSubject, folder, liveAuth, query]
  );

  useEffect(() => {
    void loadStatusAndAudit();
  }, [loadStatusAndAudit]);

  useEffect(() => {
    if (liveAuth && backendReady && effectivePerms.read) {
      void loadMessages(folder);
    }
  }, [backendReady, effectivePerms.read, folder, liveAuth, loadMessages]);

  async function handleSelectMessage(id: string) {
    setSelectedId(id);
    setLoadingThread(true);
    setNotice(null);
    const res = await fetchGmailThread(id);
    setLoadingThread(false);
    if (!res.ok) {
      setThread([]);
      setNotice({ type: 'error', message: res.error ?? 'Could not open this conversation.' });
      return;
    }
    setThread(res.thread ?? (res.message ? [res.message] : []));
  }

  async function handleModify(id: string, action: 'mark_read' | 'mark_unread' | 'archive' | 'trash') {
    const res = await modifyGmailApi(id, action);
    if (!res.ok) {
      setNotice({ type: 'error', message: res.message ?? 'Action could not be completed.' });
      return;
    }
    setNotice({ type: 'success', message: `Email updated (${action.replace('_', ' ')}).` });
    if (action === 'archive' || action === 'trash') {
      setSelectedId(null);
      setThread([]);
    }
    void loadMessages(folder);
    void loadStatusAndAudit();
  }

  async function handleCreateTask(email: GmailMessageDetail) {
    if (liveAuth) {
      await recordEmailToTaskApi(email.id, email.subject);
    }
    const defaultDept = dataset.departments[0]?.id ?? '';
    const defaultAssignee = dataset.employees[0]?.id ?? '';
    const defaultReviewer =
      dataset.employees.find((e) => e.role === 'director' || e.role === 'department_manager')?.id ??
      defaultAssignee;
    onCreateTaskFromEmail(
      buildTaskPrefillFromEmail({
        email,
        todayIso,
        defaultDepartmentId: defaultDept,
        defaultAssigneeId: defaultAssignee,
        defaultReviewerId: defaultReviewer,
      })
    );
  }

  const latestMessage = thread[thread.length - 1] ?? null;
  const unreadCount = messages.filter((m) => m.unread).length;

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            Company Mailbox · {accountEmail}
          </p>
          <h2 className="mt-0.5 flex items-center gap-2 font-display text-xl font-semibold text-sage-900">
            <span>My Emails</span>
            {unreadCount > 0 && (
              <span className="rounded-md bg-brand-green px-2 py-0.5 font-mono text-xs font-semibold text-white">
                {unreadCount} unread
              </span>
            )}
          </h2>
          <p className="mt-1 text-xs text-sage-700">
            Uses the single centrally authorized company Gmail account only. Individual employee
            Gmail inboxes are not connected here.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdminViewer && (
            <Button
              variant="secondary"
              size="sm"
              icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => setShowPermissions((v) => !v)}
            >
              {showPermissions ? 'Back to Mailbox' : 'Permissions & Audit'}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            loading={loadingList}
            disabled={!liveAuth || !backendReady}
            icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => void loadMessages(folder)}
          >
            Refresh
          </Button>
          {effectivePerms.compose && (
            <Button
              variant="primary"
              size="sm"
              disabled={!liveAuth || !backendReady}
              icon={<PenSquare className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => setComposeInitial({ mode: 'compose' })}
            >
              Compose
            </Button>
          )}
        </div>
      </div>

      {/* Honest status banner when credentials or live auth are absent */}
      {(!liveAuth || !backendReady) && (
        <div className="flex items-start gap-2.5 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-3.5 py-2.5 text-xs text-[#7A3B08]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
          <p>
            {!liveAuth ? (
              <>
                <span className="font-semibold">Preview mode:</span> Sign in with your verified
                Super Admin Gmail or authorized Company Login ID to access live company emails.
              </>
            ) : (
              <>
                <span className="font-semibold">Server Gmail credentials not configured yet:</span>{' '}
                No live emails are shown until the server environment keys are added (
                <span className="font-mono">{missingEnvKeys.join(', ')}</span>). Configure and
                connect the central account inside <span className="font-semibold">Google Integration Center</span>.
              </>
            )}
          </p>
        </div>
      )}

      {notice && (
        <div
          role={notice.type === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-3.5 py-2 text-xs ${
            notice.type === 'error'
              ? 'border-status-danger/30 bg-status-danger/8 text-status-danger'
              : 'border-dusad-green-700/30 bg-dusad-green-100/70 text-dusad-green-800'
          }`}
        >
          {notice.message}
        </div>
      )}

      {showPermissions && isAdminViewer ? (
        <EmailPermissionsPanel
          dataset={dataset}
          policy={status?.policy ?? createDefaultGmailPolicy()}
          auditLogs={auditLogs}
          liveAuth={liveAuth}
          canManage={isSuperAdmin}
          onPolicyUpdated={(policy, msg) => {
            setStatus((prev) => (prev ? { ...prev, policy, enabled: policy.enabled } : prev));
            setNotice({ type: 'success', message: msg });
            void loadStatusAndAudit();
          }}
          onError={(msg) => setNotice({ type: 'error', message: msg })}
        />
      ) : !effectivePerms.read ? (
        <Surface className="p-6">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-status-danger" aria-hidden="true" />
            <div>
              <h3 className="font-display text-base font-semibold text-sage-900">
                Shared Mailbox Access Restricted
              </h3>
              <p className="mt-1 text-xs text-sage-700">
                Your department does not currently have permission to read the central company Gmail
                mailbox. Super Admin can grant specific email functions inside Permissions &amp; Audit.
              </p>
            </div>
          </div>
        </Surface>
      ) : (
        <>
          {/* Folder Rail */}
          <div className="flex flex-wrap items-center gap-1.5">
            {FOLDERS.map((item) => {
              const Icon = item.icon;
              const active = folder === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setFolder(item.id);
                    setSelectedId(null);
                    setThread([]);
                  }}
                  className={`inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
                    active
                      ? 'border-brand-green bg-dusad-green-100/80 text-dusad-green-700'
                      : 'border-sage-400 bg-white text-sage-800 hover:bg-sage-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Search & Filters */}
          <Surface className="p-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
              <div className="relative lg:col-span-2">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-sage-600" aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search emails..."
                  aria-label="Search company emails"
                  className="h-8 w-full rounded-lg border border-sage-400 bg-white pl-8 pr-3 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
                />
              </div>
              <input
                type="text"
                value={filterFrom}
                onChange={(e) => setFilterFrom(e.target.value)}
                placeholder="From sender"
                aria-label="Filter by sender"
                className="h-8 rounded-lg border border-sage-400 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
              />
              <input
                type="text"
                value={filterSubject}
                onChange={(e) => setFilterSubject(e.target.value)}
                placeholder="Subject contains"
                aria-label="Filter by subject"
                className="h-8 rounded-lg border border-sage-400 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
              />
              <input
                type="date"
                value={dateAfter}
                onChange={(e) => setDateAfter(e.target.value)}
                aria-label="Emails from date"
                className="h-8 rounded-lg border border-sage-400 bg-white px-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
              />
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={dateBefore}
                  onChange={(e) => setDateBefore(e.target.value)}
                  aria-label="Emails before date"
                  className="h-8 min-w-0 flex-1 rounded-lg border border-sage-400 bg-white px-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!liveAuth || !backendReady}
                  onClick={() => void loadMessages(folder)}
                >
                  Go
                </Button>
              </div>
            </div>
          </Surface>

          {/* Two-pane Mailbox List & Thread Reader */}
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
            {/* List Pane */}
            <Surface className="overflow-hidden lg:col-span-5">
              <div className="flex items-center justify-between border-b border-sage-300 px-3.5 py-2.5">
                <p className="text-xs font-semibold capitalize text-sage-900">{folder}</p>
                <span className="font-mono text-[11px] text-sage-600">
                  {messages.length} shown
                </span>
              </div>

              {listError ? (
                <p className="p-4 text-xs text-status-danger">{listError}</p>
              ) : messages.length === 0 ? (
                <div className="px-4 py-10 text-center">
                  <Mail className="mx-auto h-7 w-7 text-sage-400" aria-hidden="true" />
                  <p className="mt-2 text-xs font-medium text-sage-800">
                    {backendReady
                      ? `No emails found in ${folder}.`
                      : 'Waiting for live Gmail OAuth connection'}
                  </p>
                  <p className="mt-1 text-[11px] text-sage-600">
                    {backendReady
                      ? 'Try changing folders or clearing your search filters.'
                      : 'Real company emails will appear here once server OAuth credentials are configured.'}
                  </p>
                </div>
              ) : (
                <ul className="max-h-[520px] divide-y divide-sage-200 overflow-y-auto">
                  {messages.map((msg) => {
                    const active = selectedId === msg.id;
                    return (
                      <li key={msg.id}>
                        <button
                          type="button"
                          onClick={() => void handleSelectMessage(msg.id)}
                          className={`w-full px-3.5 py-3 text-left transition-colors ${
                            active
                              ? 'bg-dusad-green-100/70'
                              : 'hover:bg-sage-100/70'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`truncate text-xs ${
                                msg.unread ? 'font-bold text-sage-900' : 'font-medium text-sage-800'
                              }`}
                            >
                              {msg.from}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-sage-600">
                              {msg.date.slice(0, 16)}
                            </span>
                          </div>
                          <p
                            className={`mt-0.5 truncate text-xs ${
                              msg.unread ? 'font-semibold text-sage-900' : 'text-sage-800'
                            }`}
                          >
                            {msg.subject}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-sage-600">
                            {msg.snippet}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Surface>

            {/* Thread Reader Pane */}
            <Surface className="p-4 lg:col-span-7">
              {loadingThread ? (
                <p className="py-10 text-center text-xs text-sage-700">Loading email conversation...</p>
              ) : !latestMessage ? (
                <div className="py-12 text-center">
                  <MailOpen className="mx-auto h-7 w-7 text-sage-400" aria-hidden="true" />
                  <p className="mt-2 text-xs font-medium text-sage-800">
                    Select an email to read the full conversation
                  </p>
                  <p className="mt-1 text-[11px] text-sage-600">
                    External HTML is automatically stripped to safe plain text before rendering.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-sage-300 pb-3">
                    <div>
                      <h3 className="font-display text-base font-semibold text-sage-900">
                        {latestMessage.subject}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-sage-700">
                        {thread.length} message(s) in thread
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {effectivePerms.reply && (
                        <>
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<Reply className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() =>
                              setComposeInitial({
                                mode: 'reply',
                                to: latestMessage.from,
                                subject: latestMessage.subject.startsWith('Re:')
                                  ? latestMessage.subject
                                  : `Re: ${latestMessage.subject}`,
                                threadId: latestMessage.threadId,
                                inReplyTo: latestMessage.messageIdHeader,
                                references: latestMessage.referencesHeader || latestMessage.messageIdHeader,
                              })
                            }
                          >
                            Reply
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<Forward className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() =>
                              setComposeInitial({
                                mode: 'forward',
                                subject: latestMessage.subject.startsWith('Fwd:')
                                  ? latestMessage.subject
                                  : `Fwd: ${latestMessage.subject}`,
                                bodyText: `\n\n--- Forwarded Message ---\nFrom: ${latestMessage.from}\nDate: ${latestMessage.date}\n\n${latestMessage.bodyText}`,
                              })
                            }
                          >
                            Forward
                          </Button>
                        </>
                      )}
                      {effectivePerms.emailToTask && (
                        <Button
                          variant="primary"
                          size="sm"
                          icon={<CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => void handleCreateTask(latestMessage)}
                        >
                          Create Task
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          void handleModify(
                            latestMessage.id,
                            latestMessage.unread ? 'mark_read' : 'mark_unread'
                          )
                        }
                      >
                        {latestMessage.unread ? 'Mark Read' : 'Mark Unread'}
                      </Button>
                      {effectivePerms.archiveTrash && (
                        <>
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<Archive className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => void handleModify(latestMessage.id, 'archive')}
                          >
                            Archive
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => setTrashTargetId(latestMessage.id)}
                          >
                            Trash
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="space-y-4">
                    {thread.map((msg) => (
                      <article
                        key={msg.id}
                        className="rounded-lg border border-sage-300 bg-sage-100/35 p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sage-200 pb-2">
                          <div>
                            <p className="font-semibold text-sage-900">{msg.from}</p>
                            <p className="text-[11px] text-sage-600">To: {msg.to}</p>
                          </div>
                          <span className="font-mono text-[10px] text-sage-600">{msg.date}</span>
                        </div>
                        <pre className="mt-2.5 whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-sage-900">
                          {msg.bodyText || '(No text content)'}
                        </pre>
                        {msg.attachments.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-2 border-t border-sage-200 pt-2.5">
                            {msg.attachments.map((att) => (
                              <button
                                key={att.attachmentId}
                                type="button"
                                onClick={() =>
                                  void downloadGmailAttachmentBlob(msg.id, att.attachmentId, att.filename)
                                }
                                className="inline-flex items-center gap-1.5 rounded border border-sage-400 bg-white px-2.5 py-1 text-[11px] font-medium text-dusad-green-700 hover:bg-dusad-green-100/50"
                              >
                                <Paperclip className="h-3 w-3" aria-hidden="true" />
                                <span>{att.filename}</span>
                                <Download className="h-3 w-3" aria-hidden="true" />
                              </button>
                            ))}
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                </div>
              )}
            </Surface>
          </div>
        </>
      )}

      {composeInitial && (
        <EmailComposeModal
          initial={composeInitial}
          accountEmail={accountEmail}
          liveReady={liveAuth && backendReady}
          onClose={() => setComposeInitial(null)}
          onSent={(msg) => {
            setComposeInitial(null);
            setNotice({ type: 'success', message: msg });
            void loadMessages(folder);
            void loadStatusAndAudit();
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(trashTargetId)}
        title="Move this email to Trash?"
        description="This moves the message to Trash in the central company Gmail account. Existing TASKPAD tasks created from this email remain intact."
        confirmLabel="Move to Trash"
        cancelLabel="Cancel"
        tone="danger"
        onConfirm={() => {
          if (trashTargetId) {
            void handleModify(trashTargetId, 'trash');
          }
          setTrashTargetId(null);
        }}
        onClose={() => setTrashTargetId(null)}
      />
    </div>
  );
}
