import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  Languages,
  MessageSquare,
  Mic,
  MicOff,
  Search,
  Send,
} from 'lucide-react';
import type { DemoDataset, TaskRecord } from '../../types/domain';
import {
  BILINGUAL_STARTERS,
  getDiscussionThreads,
  type CommunicationRouteId,
  type ThreadFilterMode,
} from '../../utils/communication';
import { getTaskComments } from '../../utils/taskWorkspace';
import { Button } from '../ui/Button';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { CommunicationSubNav } from './CommunicationSubNav';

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
  unreadCount: number;
  todayIso: string;
  onNavigate: (routeId: CommunicationRouteId) => void;
  onOpenTask: (task: TaskRecord) => void;
  onAddComment: (taskId: string, body: string) => { ok: boolean; error?: string };
}

export function TaskDiscussionView({
  dataset,
  authorisedTasks,
  actorId,
  unreadCount,
  todayIso,
  onNavigate,
  onOpenTask,
  onAddComment,
}: TaskDiscussionViewProps) {
  const [query, setQuery] = useState('');
  const [departmentId, setDepartmentId] = useState('All');
  const [mode, setMode] = useState<ThreadFilterMode>('all');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(false);

  const [draft, setDraft] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);

  const threads = useMemo(
    () =>
      getDiscussionThreads(dataset, authorisedTasks, todayIso, {
        query,
        departmentId,
        mode,
      }),
    [dataset, authorisedTasks, todayIso, query, departmentId, mode]
  );

  const activeThread = useMemo(() => {
    if (threads.length === 0) {
      return null;
    }
    return threads.find((t) => t.task.id === selectedTaskId) ?? threads[0];
  }, [threads, selectedTaskId]);

  const activeComments = useMemo(
    () => (activeThread ? getTaskComments(dataset, activeThread.task.id) : []),
    [dataset, activeThread]
  );

  const totalAuthorisedComments = useMemo(() => {
    const allowedIds = new Set(authorisedTasks.map((t) => t.id));
    return dataset.comments.filter((c) => allowedIds.has(c.taskId)).length;
  }, [dataset.comments, authorisedTasks]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore teardown error
        }
      }
    };
  }, []);

  function stopVoiceTyping() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    setListening(false);
  }

  function handleToggleVoice() {
    if (listening) {
      stopVoiceTyping();
      setVoiceNote('Voice typing stopped.');
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceNote(
        'Voice typing is not supported in this browser. Please type in English or Hindi directly.'
      );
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
          setVoiceNote(`Captured voice text (${voiceLang === 'hi-IN' ? 'Hindi' : 'English'}).`);
        }
      };
      recognition.onerror = (event) => {
        setListening(false);
        recognitionRef.current = null;
        setVoiceNote(
          event.error === 'not-allowed'
            ? 'Microphone permission denied. Allow mic access or type directly.'
            : 'Voice typing could not capture audio. Please try again or type directly.'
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
        `Listening in ${voiceLang === 'hi-IN' ? 'Hindi (hi-IN)' : 'English (en-IN)'}...`
      );
    } catch {
      setListening(false);
      setVoiceNote('Voice typing could not start in this environment. Please type directly.');
    }
  }

  function handleSelectThread(taskId: string) {
    setSelectedTaskId(taskId);
    setMobileShowThread(true);
    setFormError(null);
    stopVoiceTyping();
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeThread) {
      return;
    }
    const result = onAddComment(activeThread.task.id, draft);
    if (!result.ok) {
      setFormError(result.error ?? 'Please enter a message before posting.');
      return;
    }
    setDraft('');
    setFormError(null);
    setVoiceNote(null);
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold text-charcoal-900">
            Task Discussion
          </h2>
          <p className="mt-1 text-sm text-charcoal-500">
            Threaded English / Hindi conversations linked directly to demo tasks and browser
            LocalStorage notifications.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-charcoal-500">
          <Languages className="h-3.5 w-3.5 text-brand-green" aria-hidden="true" />
          <span>English &amp; Hindi supported</span>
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
          <div className="border-b border-charcoal-100 p-4">
            <div className="relative">
              <label htmlFor="discussion-search" className="sr-only">
                Search discussion threads
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400"
                aria-hidden="true"
              />
              <input
                id="discussion-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search task ID, title, or message..."
                className="h-9 w-full rounded-lg border border-charcoal-200 bg-charcoal-50 pl-9 pr-3 text-xs text-charcoal-900 placeholder:text-charcoal-400 focus:border-brand-green focus:bg-white"
              />
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="discussion-mode" className="sr-only">
                  Filter threads by activity
                </label>
                <select
                  id="discussion-mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as ThreadFilterMode)}
                  className="h-9 w-full rounded-lg border border-charcoal-200 bg-white px-2.5 text-xs text-charcoal-700 focus:border-brand-green"
                >
                  <option value="all">All Threads ({authorisedTasks.length})</option>
                  <option value="with_comments">With Comments</option>
                  <option value="no_comments">No Comments Yet</option>
                </select>
              </div>
              <div>
                <label htmlFor="discussion-dept" className="sr-only">
                  Filter threads by department
                </label>
                <select
                  id="discussion-dept"
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-charcoal-200 bg-white px-2.5 text-xs text-charcoal-700 focus:border-brand-green"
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
          </div>

          <div className="max-h-[540px] flex-1 divide-y divide-charcoal-100 overflow-y-auto">
            {threads.length === 0 ? (
              <EmptyState
                title="No matching threads"
                description="Try clearing your search or switching the thread filter."
                actionLabel="Reset filters"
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
                        ? 'border-l-brand-green bg-brand-green-soft/50'
                        : 'border-l-transparent hover:bg-charcoal-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-charcoal-500">
                          {thread.task.id}
                        </span>
                        {thread.overdue && (
                          <span className="text-[11px] font-semibold text-status-danger">
                            Overdue
                          </span>
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-charcoal-500">
                        <MessageSquare className="h-3 w-3" aria-hidden="true" />
                        {thread.commentCount}
                      </span>
                    </div>
                    <p className="text-sm font-semibold leading-snug text-charcoal-900">
                      {thread.task.title}
                    </p>
                    <p className="text-xs text-charcoal-500">
                      {thread.departmentName}
                      {thread.task.subDepartment ? ` · ${thread.task.subDepartment}` : ''} ·{' '}
                      {thread.task.status}
                    </p>
                    {thread.latestComment ? (
                      <p className="line-clamp-1 text-xs text-charcoal-600">
                        <span className="font-medium text-charcoal-800">
                          {thread.latestComment.authorName.replace(' (Demo)', '')}:
                        </span>{' '}
                        {thread.latestComment.body}
                      </p>
                    ) : (
                      <p className="text-xs italic text-charcoal-400">No messages posted yet.</p>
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
              title="Select a task thread"
              description="Choose any authorised task on the left to view or post English / Hindi updates."
            />
          ) : (
            <>
              <div className="border-b border-charcoal-100 p-4 sm:p-5">
                <button
                  type="button"
                  onClick={() => setMobileShowThread(false)}
                  className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-charcoal-600 hover:text-charcoal-900 lg:hidden"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back to threads</span>
                </button>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-charcoal-500">
                      <span className="font-mono font-semibold text-charcoal-700">
                        {activeThread.task.id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{activeThread.task.status}</span>
                      <span aria-hidden="true">·</span>
                      <span className={activeThread.overdue ? 'font-semibold text-status-danger' : ''}>
                        Due {activeThread.task.dueDate} {activeThread.task.dueTime}
                      </span>
                    </div>
                    <h3 className="mt-1 font-display text-base font-semibold text-charcoal-900 sm:text-lg">
                      {activeThread.task.title}
                    </h3>
                    <p className="mt-1 text-xs text-charcoal-500">
                      Assignee: <strong className="font-medium text-charcoal-700">{activeThread.assigneeName}</strong> · Reviewer:{' '}
                      <strong className="font-medium text-charcoal-700">{activeThread.reviewerName}</strong>
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() => onOpenTask(activeThread.task)}
                  >
                    Open Full Task
                  </Button>
                </div>
              </div>

              {/* Message Feed */}
              <div className="flex max-h-[360px] min-h-[240px] flex-1 flex-col gap-3 overflow-y-auto bg-charcoal-50/60 p-4 sm:p-5">
                {activeComments.length === 0 ? (
                  <div className="my-auto text-center">
                    <p className="text-sm font-medium text-charcoal-700">
                      Start the discussion for {activeThread.task.id}
                    </p>
                    <p className="mt-1 text-xs text-charcoal-500">
                      Post a message in English, Hindi, or both. Teammates in this demo session
                      receive a local notification.
                    </p>
                  </div>
                ) : (
                  activeComments.map((comment) => {
                    const isMine = comment.authorId === actorId;
                    return (
                      <article
                        key={comment.id}
                        className={`flex flex-col gap-1 rounded-xl border p-3.5 ${
                          isMine
                            ? 'ml-6 border-brand-green/25 bg-brand-green-soft/60 sm:ml-12'
                            : 'mr-6 border-charcoal-200 bg-white sm:mr-12'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-charcoal-900">
                            {comment.authorName}
                            {isMine ? ' (You)' : ''}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-charcoal-500">
                            {comment.createdAt}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap text-sm leading-relaxed text-charcoal-800">
                          {comment.body}
                        </p>
                      </article>
                    );
                  })
                )}
              </div>

              {/* Composer */}
              <form
                onSubmit={handleSubmit}
                className="border-t border-charcoal-100 bg-white p-4 sm:p-5"
              >
                <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] font-medium text-charcoal-500">
                    Quick starters:
                  </span>
                  {BILINGUAL_STARTERS.map((starter) => (
                    <button
                      key={starter.label}
                      type="button"
                      onClick={() => {
                        setDraft(starter.text);
                        setFormError(null);
                      }}
                      className="rounded-md border border-charcoal-200 bg-charcoal-50 px-2 py-1 text-[11px] font-medium text-charcoal-700 hover:border-brand-green/40 hover:bg-brand-green-soft hover:text-brand-green-text"
                    >
                      {starter.label}
                    </button>
                  ))}
                </div>

                <label htmlFor="discussion-composer" className="sr-only">
                  Write a comment in English or Hindi
                </label>
                <textarea
                  id="discussion-composer"
                  rows={3}
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (formError) {
                      setFormError(null);
                    }
                  }}
                  placeholder="Write a task update in English or Hindi... / अंग्रेजी या हिंदी में संदेश लिखें..."
                  className="w-full rounded-lg border border-charcoal-200 bg-white px-3 py-2 text-sm text-charcoal-900 placeholder:text-charcoal-400 focus:border-brand-green"
                />

                {formError && (
                  <p role="alert" className="mt-1.5 text-xs font-medium text-status-danger">
                    {formError}
                  </p>
                )}

                <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor="voice-lang" className="sr-only">
                      Voice typing language
                    </label>
                    <select
                      id="voice-lang"
                      value={voiceLang}
                      onChange={(e) => setVoiceLang(e.target.value as 'en-IN' | 'hi-IN')}
                      disabled={listening}
                      className="h-9 rounded-lg border border-charcoal-200 bg-white px-2.5 text-xs text-charcoal-700 disabled:opacity-60"
                    >
                      <option value="en-IN">Voice: English (IN)</option>
                      <option value="hi-IN">Voice: Hindi (हिंदी)</option>
                    </select>
                    <Button
                      variant={listening ? 'danger' : 'secondary'}
                      size="sm"
                      icon={
                        listening ? (
                          <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                        )
                      }
                      onClick={handleToggleVoice}
                    >
                      {listening ? 'Stop Mic' : 'Voice Type'}
                    </Button>
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    icon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                  >
                    Send Comment
                  </Button>
                </div>

                <p className="mt-2.5 text-[11px] text-charcoal-500">
                  {voiceNote ??
                    (speechSupported
                      ? 'Optional browser voice typing is available via your browser speech API. No audio is uploaded by this app.'
                      : 'Voice typing is unavailable in this browser; please type directly in English or Hindi.')}
                </p>
              </form>
            </>
          )}
        </Surface>
      </div>
    </div>
  );
}
