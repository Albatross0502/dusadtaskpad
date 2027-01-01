import { Paperclip } from 'lucide-react';
import type {
  EmployeeRecord,
  TaskAttachmentRecord,
  TaskCommentAttachmentRef,
} from '../../types/domain';
import { useLanguage } from '../../contexts/LanguageContext';
import { parseCommentBodySegments } from '../../utils/communication';

interface CommentBodyProps {
  body: string;
  employees: EmployeeRecord[];
  attachmentRefs?: TaskCommentAttachmentRef[];
  taskAttachments?: TaskAttachmentRecord[];
  onPreviewAttachment?: (attachment: TaskAttachmentRecord) => void;
}

export function CommentBody({
  body,
  employees,
  attachmentRefs,
  taskAttachments,
  onPreviewAttachment,
}: CommentBodyProps) {
  const { t } = useLanguage();
  const segments = parseCommentBodySegments(body, employees);
  const attMap = new Map((taskAttachments ?? []).map((a) => [a.id, a]));

  return (
    <div className="flex flex-col gap-2">
      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-sage-800">
        {segments.map((seg, idx) =>
          seg.type === 'mention' && seg.employee ? (
            <span
              key={`${idx}-${seg.employee.id}`}
              title={`${seg.employee.name} · ${seg.employee.designation}`}
              className="inline rounded bg-dusad-green-100 px-1 py-0.5 font-semibold text-dusad-green-700"
            >
              {seg.text}
            </span>
          ) : (
            <span key={idx}>{seg.text}</span>
          )
        )}
      </p>

      {attachmentRefs && attachmentRefs.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {attachmentRefs.map((ref) => {
            const resolved = attMap.get(ref.attachmentId);
            const isMissing = !resolved;
            const label =
              ref.storageKind === 'google_drive'
                ? 'Google Drive'
                : ref.storageKind === 'supabase'
                  ? 'Supabase'
                  : ref.storageKind === 'indexeddb'
                    ? 'IndexedDB'
                    : ref.storageKind === 'localstorage'
                      ? 'Local'
                      : t('comm.attachments.metadataShort');

            return (
              <button
                key={ref.attachmentId}
                type="button"
                disabled={isMissing || !onPreviewAttachment}
                onClick={() => {
                  if (resolved && onPreviewAttachment) {
                    onPreviewAttachment(resolved);
                  }
                }}
                title={
                  isMissing
                    ? t('comm.discussion.attachmentRemoved')
                    : t('comm.discussion.previewAttachmentAria', { name: ref.name })
                }
                className={`inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-left text-[11px] font-medium transition-colors ${
                  isMissing
                    ? 'cursor-not-allowed border-sage-400 bg-sage-100 text-sage-600 line-through'
                    : 'border-brand-green/30 bg-white text-dusad-green-700 hover:border-brand-green hover:bg-dusad-green-100/70'
                }`}
              >
                <Paperclip className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="max-w-[200px] truncate">{ref.name}</span>
                {!isMissing && (
                  <span className="shrink-0 font-mono text-[10px] text-sage-600">
                    ({label})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
