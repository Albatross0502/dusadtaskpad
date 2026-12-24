import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  CornerDownRight,
  ExternalLink,
  Languages,
  MessageSquare,
  Mic,
  MicOff,
  Paperclip,
  Search,
  Send,
  Upload,
  X,
} from 'lucide-react';
import type {
  DemoDataset,
  TaskAttachmentRecord,
  TaskCommentRecord,
  TaskRecord,
} from '../../types/domain';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  BILINGUAL_STARTERS,
  buildCommentAttachmentRefs,
  extractMentionedEmployeeIds,
  getDiscussionThreads,
  groupCommentsIntoThreads,
  type CommunicationRouteId,
  type ThreadFilterMode,
} from '../../utils/communication';
import {
  MAX_INLINE_ATTACHMENT_BYTES,
  formatFileSize,
  getTaskAttachments,
  getTaskComments,
  type AddTaskCommentOptions,
} from '../../utils/taskWorkspace';
import {
  MAX_INDEXEDDB_ATTACHMENT_BYTES,
  saveFileBlob,
} from '../../utils/fileStore';
import { Button } from '../ui/Button';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { AttachmentPreviewModal } from './AttachmentPreviewModal';
import { CommentBody } from './CommentBody';
import { CommunicationSubNav } from './CommunicationSubNav';
import { MentionTextarea } from './MentionTextarea';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

interface TaskDiscussionViewProps {
  dataset: DemoDataset;
  authorisedTasks: TaskRecord[];
  actorId: string;
  actorName: string;
  timestamp: string;
  unreadCount: number;
  todayIso: string;
  onNavigate: (routeId: CommunicationRouteId) => void;
  onOpenTask: (task: TaskRecord) => void;
  onAddComment: (
    taskId: string,
    body: string,
    options?: AddTaskCommentOptions
  ) => { ok: boolean; error?: string };
  onAddAttachment: (taskId: string, attachment: TaskAttachmentRecord) => void;
}

export function TaskDiscussionView({
  dataset,
  authorisedTasks,
  actorId,
  actorName,
  timestamp,
  unreadCount,
  todayIso,
  onNavigate,
  onOpenTask,
  onAddComment,
  onAddAttachment,
}: TaskDiscussionViewProps) {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [departmentId, setDepartmentId] = useState('All');
  const [mode, setMode] = useState<ThreadFilterMode>('all');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(false);

  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<TaskCommentRecord | null>(null);
  const [linkedAttachmentIds, setLinkedAttachmentIds] = useState<string[]>([]);
  const [attachPickerOpen, setAttachPickerOpen] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<TaskAttachmentRecord | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);

  // Voice typing language is intentionally independent of the active UI language.
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);

  const effectiveDepartmentId =
    departmentId === 'All' || dataset.departments.some((d) => d.id === departmentId)
      ? departmentId
      : 'All';

  const threads = useMemo(
    () =>
      getDiscussionThreads(dataset, authorisedTasks, todayIso, {
        query,
        departmentId: effectiveDepartmentId,
        mode,
      }),
    [dataset, authorisedTasks, todayIso, query, effectiveDepartmentId, mode]
  );

  const activeThread = useMemo(() => {
    if (threads.length === 0) {
      return null;
    }
    return threads.find((th) => th.task.id === selectedTaskId) ?? threads[0];
  }, [threads, selectedTaskId]);

  const activeComments = useMemo(
    () => (activeThread ? getTaskComments(dataset, activeThread.task.id) : []),
    [dataset, activeThread]
  );

  const commentThreads = useMemo(
    () => groupCommentsIntoThreads(activeComments),
    [activeComments]
  );

  const activeTaskAttachments = useMemo(
    () => (activeThread ? getTaskAttachments(activeThread.task) : []),
    [activeThread]
  );

  const totalAuthorisedComments = useMemo(() => {
    const allowedIds = new Set(authorisedTasks.map((tk) => tk.id));
    return dataset.comments.filter((c) => allowedIds.has(c.taskId)).length;
  }, [dataset.comments, authorisedTasks]);

  const starterLabels = [
    t('comm.discussion.starterStatus'),
    t('comm.discussion.starterClarify'),
    t('comm.discussion.starterEvidence'),
    t('comm.discussion.starterCorrection'),
  ];

  function stopVoiceTyping() {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    }
    setListening(false);
  }

  useEffect(() => {
    return () => {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      if (rec) {
        try {
          rec.onresult = null;
          rec.onerror = null;
          rec.onend = null;
          rec.stop();
        } catch {
          // Ignore teardown error
        }
      }
    };
  }, []);

  function handleToggleVoice() {
    if (listening) {
      stopVoiceTyping();
      setVoiceNote(t('comm.discussion.voiceStopped'));
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceNote(t('comm.discussion.voiceUnsupported'));
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = voiceLang;
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.onresult = (event) => {
        const transcripts: string[] = [];
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          if (event.results[i].isFinal) {
            transcripts.push(event.results[i][0].transcript.trim());
          }
        }
        const phrase = transcripts.filter(Boolean).join(' ');
        if (phrase) {
          setDraft((prev) => (prev.trim() ? `${prev.trim()} ${phrase}` : phrase));
          setFormError(null);
          setVoiceNote(
            t('comm.discussion.voiceCaptured', {
              lang: voiceLang === 'hi-IN' ? 'Hindi' : 'English',
            })
          );
        }
      };
      recognition.onerror = (event) => {
        setListening(false);
        recognitionRef.current = null;
        setVoiceNote(
          event.error === 'not-allowed'
            ? t('comm.discussion.voiceDenied')
            : t('comm.discussion.voiceError')
        );
      };
      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };
      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
      setVoiceNote(
        t('comm.discussion.voiceListening', {
          lang: voiceLang === 'hi-IN' ? 'Hindi (hi-IN)' : 'English (en-IN)',
        })
      );
    } catch {
      setListening(false);
      setVoiceNote(t('comm.discussion.voiceStartFailed'));
    }
  }

  function handleSelectThread(taskId: string) {
    setSelectedTaskId(taskId);
    setMobileShowThread(true);
    setReplyTo(null);
    setLinkedAttachmentIds([]);
    setAttachPickerOpen(false);
    setFormError(null);
    stopVoiceTyping();
  }

  function toggleLinkedAttachment(attId: string) {
    setLinkedAttachmentIds((prev) =>
      prev.includes(attId) ? prev.filter((id) => id !== attId) : [...prev, attId]
    );
    setFormError(null);
  }

  async function handleQuickUploadAndLink(event: ChangeEvent<HTMLInputElement>) {
    if (!activeThread) {
      return;
    }
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    setFormError(null);
    setUploadBusy(true);
    const attId = `ATT-${Date.now()}`;
    const baseAttachment: TaskAttachmentRecord = {
      id: attId,
      name: file.name,
      sizeBytes: file.size,
      mimeType: file.type || 'application/octet-stream',
      uploadedById: actorId,
      uploadedByName: actorName,
      uploadedAt: timestamp,
    };

    try {
      if (file.size <= MAX_INLINE_ATTACHMENT_BYTES) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            typeof reader.result === 'string'
              ? resolve(reader.result)
              : reject(new Error(t('comm.discussion.uploadError')));
          reader.onerror = () => reject(new Error(t('comm.discussion.uploadError')));
          reader.readAsDataURL(file);
        });
        onAddAttachment(activeThread.task.id, {
          ...baseAttachment,
          dataUrl,
          storageKind: 'localstorage',
        });
        setLinkedAttachmentIds((prev) => (prev.includes(attId) ? prev : [...prev, attId]));
        return;
      }

      if (file.size <= MAX_INDEXEDDB_ATTACHMENT_BYTES) {
        const stored = await saveFileBlob(attId, file, {
          name: file.name,
          mimeType: baseAttachment.mimeType,
          sizeBytes: file.size,
        });
        onAddAttachment(activeThread.task.id, {
          ...baseAttachment,
          storageKind: stored.ok ? 'indexeddb' : 'metadata',
          previewNote: stored.ok
            ? 'Stored locally in browser IndexedDB on this device.'
            : `Stored as metadata only (${stored.error ?? 'IndexedDB unavailable'}).`,
        });
        setLinkedAttachmentIds((prev) => (prev.includes(attId) ? prev : [...prev, attId]));
        return;
      }

      onAddAttachment(activeThread.task.id, {
        ...baseAttachment,
        storageKind: 'metadata',
        previewNote: `Stored as metadata only (exceeds ${formatFileSize(
          MAX_INDEXEDDB_ATTACHMENT_BYTES
        )} browser demo cap).`,
      });
      setLinkedAttachmentIds((prev) => (prev.includes(attId) ? prev : [...prev, attId]));
    } catch {
      setFormError(t('comm.discussion.uploadError'));
    } finally {
      setUploadBusy(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeThread) {
      return;
    }
    const mentionedEmployeeIds = extractMentionedEmployeeIds(draft, dataset.employees);
    const attachmentRefs = buildCommentAttachmentRefs(activeThread.task, linkedAttachmentIds);
    const result = onAddComment(activeThread.task.id, draft, {
      parentCommentId: replyTo?.id ?? null,
      mentionedEmployeeIds,
      attachmentRefs,
    });
    if (!result.ok) {
      setFormError(result.error ?? 'Please enter a message before posting.');
      return;
    }
    setDraft('');
    setReplyTo(null);
    setLinkedAttachmentIds([]);
    setAttachPickerOpen(false);
    setFormError(null);
    setVoiceNote(null);
  }

  const activeLinkedMeta = activeTaskAttachments.filter((a) =>
    linkedAttachmentIds.includes(a.id)
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            {t('comm.discussion.eyebrow')}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            {t('comm.discussion.title')}
          </h2>
          <p className="mt-1 text-sm text-sage-700">{t('comm.discussion.subtitle')}</p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs font-medium text-sage-700">
          <Languages className="h-3.5 w-3.5 text-brand-green" aria-hidden="true" />
          <span>{t('comm.discussion.langBadge')}</span>
        </span>
      </div>

      <CommunicationSubNav
        activeRouteId="comm-discussion"
        unreadCount={unreadCount}
        commentCount={totalAuthorisedComments}
        onNavigate={onNavigate}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Thread List Pane */}
        <Surface
          className={`flex flex-col overflow-hidden lg:col-span-5 ${
            mobileShowThread ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="border-b border-sage-400/80 p-4">
            <div className="relative">
              <label htmlFor="discussion-search" className="sr-only">
                {t('comm.discussion.searchLabel')}
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
                aria-hidden="true"
              />
              <input
                id="discussion-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('comm.discussion.searchPlaceholder')}
                className="h-9 w-full rounded-lg border border-sage-500 bg-white pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/70 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="discussion-mode" className="sr-only">
                  {t('comm.discussion.modeLabel')}
                </label>
                <select
                  id="discussion-mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as ThreadFilterMode)}
                  className="h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                >
                  <option value="all">
                    {t('comm.discussion.allThreads', { count: authorisedTasks.length })}
                  </option>
                  <option value="with_comments">{t('comm.discussion.withComments')}</option>
                  <option value="no_comments">{t('comm.discussion.noComments')}</option>
                </select>
              </div>
              <div>
                <label htmlFor="discussion-dept" className="sr-only">
                  {t('comm.discussion.deptLabel')}
                </label>
                <select
                  id="discussion-dept"
                  value={effectiveDepartmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                >
                  <option value="All">{t('comm.discussion.allDepartments')}</option>
                  {dataset.departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="max-h-[580px] flex-1 divide-y divide-sage-400/60 overflow-y-auto">
            {threads.length === 0 ? (
              <EmptyState
                title={t('comm.discussion.emptyThreadsTitle')}
                description={t('comm.discussion.emptyThreadsDesc')}
                actionLabel={t('comm.discussion.resetFilters')}
                onAction={() => {
                  setQuery('');
                  setDepartmentId('All');
                  setMode('all');
                }}
              />
            ) : (
              threads.map((thread) => {
                const isSelected = activeThread?.task.id === thread.task.id;
                return (
                  <button
                    key={thread.task.id}
                    type="button"
                    onClick={() => handleSelectThread(thread.task.id)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={`flex w-full flex-col gap-1.5 border-l-2 px-4 py-3 text-left transition-colors ${
                      isSelected
                        ? 'border-l-brand-green bg-dusad-green-100/45'
                        : 'border-l-transparent hover:bg-sage-100/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-sage-700">
                          {thread.task.id}
                        </span>
                        {thread.overdue && (
                          <span className="text-[11px] font-semibold text-status-danger">
                            {t('comm.discussion.overdue')}
                          </span>
                        )}
                      </span>
                      <span className="inline-flex items-center gap-2 font-mono text-[11px] tabular-nums text-sage-700">
                        {thread.attachmentCount > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-dusad-green-700">
                            <Paperclip className="h-3 w-3" aria-hidden="true" />
                            {thread.attachmentCount}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare className="h-3 w-3" aria-hidden="true" />
                          {thread.commentCount}
                        </span>
                      </span>
                    </div>
                    <p className="text-sm font-semibold leading-snug text-sage-900">
                      {thread.task.title}
                    </p>
                    <p className="text-xs text-sage-700">
                      {thread.departmentName}
                      {thread.task.subDepartment ? ` · ${thread.task.subDepartment}` : ''} ·{' '}
                      {thread.task.status}
                      {thread.replyCount > 0
                        ? ` · ${
                            thread.replyCount === 1
                              ? t('comm.discussion.replyCountOne')
                              : t('comm.discussion.replyCountMany', { count: thread.replyCount })
                          }`
                        : ''}
                    </p>
                    {thread.latestComment ? (
                      <p className="line-clamp-1 text-xs text-sage-800">
                        <span className="font-medium text-sage-900">
                          {thread.latestComment.authorName.replace(' (Demo)', '')}:
                        </span>{' '}
                        {thread.latestComment.body}
                      </p>
                    ) : (
                      <p className="text-xs italic text-sage-700/80">
                        {t('comm.discussion.noMessagesPreview')}
                      </p>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </Surface>

        {/* Active Conversation Pane */}
        <Surface
          className={`flex flex-col overflow-hidden lg:col-span-7 ${
            mobileShowThread ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!activeThread ? (
            <EmptyState
              title={t('comm.discussion.selectThreadTitle')}
              description={t('comm.discussion.selectThreadDesc')}
            />
          ) : (
            <>
              <div className="border-b border-sage-400/80 p-4 sm:p-5">
                <button
                  type="button"
                  onClick={() => setMobileShowThread(false)}
                  className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-sage-800 hover:text-sage-900 lg:hidden"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('comm.discussion.backToThreads')}</span>
                </button>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-sage-700">
                      <span className="font-mono font-semibold text-sage-900">
                        {activeThread.task.id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{activeThread.task.status}</span>
                      <span aria-hidden="true">·</span>
                      <span className={activeThread.overdue ? 'font-semibold text-status-danger' : ''}>
                        {t('comm.discussion.duePrefix', {
                          date: activeThread.task.dueDate,
                          time: activeThread.task.dueTime,
                        })}
                      </span>
                    </div>
                    <h3 className="mt-1 font-display text-base font-semibold text-sage-900 sm:text-lg">
                      {activeThread.task.title}
                    </h3>
                    <p className="mt-1 text-xs text-sage-700">
                      {t('comm.discussion.assigneeLabel')}{' '}
                      <strong className="font-medium text-sage-900">
                        {activeThread.assigneeName}
                      </strong>{' '}
                      · {t('comm.discussion.reviewerLabel')}{' '}
                      <strong className="font-medium text-sage-900">
                        {activeThread.reviewerName}
                      </strong>
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() => onOpenTask(activeThread.task)}
                  >
                    {t('comm.discussion.openFullTask')}
                  </Button>
                </div>
              </div>

              {/* Threaded Message Feed */}
              <div className="flex max-h-[380px] min-h-[240px] flex-1 flex-col gap-3 overflow-y-auto bg-sage-100/75 p-4 sm:p-5">
                {commentThreads.length === 0 ? (
                  <div className="my-auto text-center">
                    <p className="text-sm font-medium text-sage-900">
                      {t('comm.discussion.startThreadTitle', { id: activeThread.task.id })}
                    </p>
                    <p className="mt-1 text-xs text-sage-700">
                      {t('comm.discussion.startThreadDesc')}
                    </p>
                  </div>
                ) : (
                  commentThreads.map((node) => {
                    const { comment, replies } = node;
                    const isMine = comment.authorId === actorId;
                    return (
                      <div key={comment.id} className="flex flex-col gap-2">
                        <article
                          className={`flex flex-col gap-1.5 rounded-xl border p-3.5 ${
                            isMine
                              ? 'ml-4 border-brand-green/25 bg-dusad-green-100/60 sm:ml-10'
                              : 'border-sage-400 bg-white'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-sage-900">
                              {comment.authorName}
                              {isMine ? t('comm.discussion.youSuffix') : ''}
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] tabular-nums text-sage-700">
                                {comment.createdAt}
                              </span>
                              <button
                                type="button"
                                onClick={() => setReplyTo(comment)}
                                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-dusad-green-700 transition-colors hover:bg-dusad-green-100"
                              >
                                <CornerDownRight className="h-3 w-3" aria-hidden="true" />
                                <span>{t('comm.discussion.replyBtn')}</span>
                              </button>
                            </div>
                          </div>
                          <CommentBody
                            body={comment.body}
                            employees={dataset.employees}
                            attachmentRefs={comment.attachmentRefs}
                            taskAttachments={activeTaskAttachments}
                            onPreviewAttachment={setPreviewAttachment}
                          />
                        </article>

                        {replies.length > 0 && (
                          <div className="ml-5 flex flex-col gap-2 border-l-2 border-sage-400 pl-3 sm:ml-9">
                            {replies.map((reply) => {
                              const replyMine = reply.authorId === actorId;
                              return (
                                <article
                                  key={reply.id}
                                  className={`flex flex-col gap-1 rounded-lg border p-3 ${
                                    replyMine
                                      ? 'border-brand-green/25 bg-dusad-green-100/50'
                                      : 'border-sage-400 bg-white'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-sage-900">
                                      <CornerDownRight
                                        className="h-3 w-3 text-sage-600"
                                        aria-hidden="true"
                                      />
                                      <span>
                                        {reply.authorName}
                                        {replyMine ? t('comm.discussion.youSuffix') : ''}
                                      </span>
                                    </span>
                                    <span className="font-mono text-[11px] tabular-nums text-sage-700">
                                      {reply.createdAt}
                                    </span>
                                  </div>
                                  <CommentBody
                                    body={reply.body}
                                    employees={dataset.employees}
                                    attachmentRefs={reply.attachmentRefs}
                                    taskAttachments={activeTaskAttachments}
                                    onPreviewAttachment={setPreviewAttachment}
                                  />
                                </article>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Composer */}
              <form
                onSubmit={handleSubmit}
                className="border-t border-sage-400/80 bg-white p-4 sm:p-5"
              >
                {replyTo && (
                  <div className="mb-2.5 flex items-center justify-between gap-2 rounded-lg border border-brand-green/30 bg-dusad-green-100/60 px-3 py-1.5 text-xs text-dusad-green-700">
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <CornerDownRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate font-medium">
                        {t('comm.discussion.replyingTo', {
                          name: replyTo.authorName.replace(' (Demo)', ''),
                        })}
                      </span>
                    </span>
                    <button
                      type="button"
                      aria-label={t('comm.discussion.cancelReply')}
                      onClick={() => setReplyTo(null)}
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-brand-green/15"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}

                <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] font-medium text-sage-700">
                    {t('comm.discussion.quickStarters')}
                  </span>
                  {BILINGUAL_STARTERS.map((starter, idx) => (
                    <button
                      key={starter.label}
                      type="button"
                      onClick={() => {
                        setDraft(starter.text);
                        setFormError(null);
                      }}
                      className="rounded-md border border-sage-400 bg-sage-100 px-2 py-1 text-[11px] font-medium text-sage-800 transition-colors hover:border-brand-green/40 hover:bg-dusad-green-100/80 hover:text-dusad-green-700"
                    >
                      {starterLabels[idx] ?? starter.label}
                    </button>
                  ))}
                </div>

                <label htmlFor="discussion-composer" className="sr-only">
                  {t('comm.discussion.composerLabel')}
                </label>
                <MentionTextarea
                  id="discussion-composer"
                  rows={3}
                  value={draft}
                  employees={dataset.employees}
                  departments={dataset.departments}
                  excludeEmployeeId={actorId}
                  placeholder={t('comm.discussion.composerPlaceholder')}
                  onChange={(nextVal) => {
                    setDraft(nextVal);
                    if (formError) {
                      setFormError(null);
                    }
                  }}
                />

                {activeLinkedMeta.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {activeLinkedMeta.map((att) => (
                      <span
                        key={att.id}
                        className="inline-flex items-center gap-1 rounded-md border border-brand-green/30 bg-dusad-green-100/60 px-2 py-0.5 text-[11px] font-medium text-dusad-green-700"
                      >
                        <Paperclip className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span className="max-w-[180px] truncate">{att.name}</span>
                        <button
                          type="button"
                          aria-label={t('comm.discussion.removeLinkAria', { name: att.name })}
                          onClick={() => toggleLinkedAttachment(att.id)}
                          className="ml-0.5 rounded p-0.5 hover:bg-brand-green/15"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {attachPickerOpen && (
                  <div className="mt-2 rounded-lg border border-sage-400 bg-sage-100/80 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold text-sage-800">
                        {t('comm.discussion.attachPickerTitle')}
                      </p>
                      <button
                        type="button"
                        onClick={() => setAttachPickerOpen(false)}
                        className="rounded p-0.5 text-sage-600 hover:text-sage-900"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    {activeTaskAttachments.length === 0 ? (
                      <p className="text-[11px] text-sage-700">
                        {t('comm.discussion.noTaskFiles')}
                      </p>
                    ) : (
                      <ul className="space-y-1">
                        {activeTaskAttachments.map((att) => {
                          const checked = linkedAttachmentIds.includes(att.id);
                          return (
                            <li key={att.id}>
                              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-sage-400/70 bg-white px-2.5 py-1.5 text-xs hover:bg-dusad-green-100/40">
                                <span className="flex min-w-0 items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleLinkedAttachment(att.id)}
                                    className="h-3.5 w-3.5 accent-brand-green"
                                  />
                                  <span className="truncate font-medium text-sage-900">
                                    {att.name}
                                  </span>
                                </span>
                                <span className="shrink-0 font-mono text-[10px] text-sage-600">
                                  {formatFileSize(att.sizeBytes)}
                                </span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}

                {formError && (
                  <p role="alert" className="mt-1.5 text-xs font-medium text-status-danger">
                    {formError}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5 xl:flex-nowrap">
                  <div className="flex flex-wrap items-center gap-1.5 xl:flex-nowrap">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="px-2.5!"
                      icon={<Paperclip className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => setAttachPickerOpen((prev) => !prev)}
                    >
                      {t('comm.discussion.linkFileBtn')}
                    </Button>
                    <label
                      htmlFor={`disc-upload-${activeThread.task.id}`}
                      className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-sage-500 bg-white px-2.5 text-xs font-medium text-sage-900 transition-colors hover:border-brand-green/50 hover:bg-sage-100 ${
                        uploadBusy ? 'pointer-events-none opacity-60' : ''
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('comm.discussion.uploadLinkBtn')}</span>
                      <input
                        id={`disc-upload-${activeThread.task.id}`}
                        type="file"
                        onChange={(e) => void handleQuickUploadAndLink(e)}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 xl:flex-nowrap">
                    <label htmlFor="voice-lang" className="sr-only">
                      {t('comm.discussion.voiceLangLabel')}
                    </label>
                    <select
                      id="voice-lang"
                      value={voiceLang}
                      onChange={(e) => setVoiceLang(e.target.value as 'en-IN' | 'hi-IN')}
                      disabled={listening}
                      className="h-9 max-w-[148px] rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20 disabled:opacity-60"
                    >
                      <option value="en-IN">{t('comm.discussion.voiceEn')}</option>
                      <option value="hi-IN">{t('comm.discussion.voiceHi')}</option>
                    </select>
                    <Button
                      variant={listening ? 'danger' : 'secondary'}
                      size="sm"
                      className="px-2.5!"
                      icon={
                        listening ? (
                          <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                        )
                      }
                      onClick={handleToggleVoice}
                    >
                      {listening ? t('comm.discussion.voiceStop') : t('comm.discussion.voiceStart')}
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      className="px-2.5!"
                      icon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                      {replyTo
                        ? t('comm.discussion.sendReply')
                        : t('comm.discussion.sendComment')}
                    </Button>
                  </div>
                </div>

                <p className="mt-2.5 text-[11px] text-sage-700">
                  {voiceNote ??
                    (speechSupported
                      ? t('comm.discussion.voiceNoteDefault')
                      : t('comm.discussion.voiceNoteUnavailable'))}
                </p>
              </form>
            </>
          )}
        </Surface>
      </div>

      <AttachmentPreviewModal
        attachment={previewAttachment}
        taskId={activeThread?.task.id}
        onClose={() => setPreviewAttachment(null)}
        onOpenTask={
          activeThread
            ? () => {
                const task = activeThread.task;
                setPreviewAttachment(null);
                onOpenTask(task);
              }
            : undefined
        }
      />
    </div>
  );
}
