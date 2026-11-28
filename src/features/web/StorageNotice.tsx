import { HardDrive } from 'lucide-react';
import { useId, type MouseEvent } from 'react';
import { useTranslation } from '@/features/shell/useTranslation';
import { FOCUS_RING } from '@/lib/ui/focus';
import { TARGET_SIZE } from '@/lib/ui/target';
import { STRIP_LAYOUT } from '@/lib/ui/strip';
import { NOTICE_ACTION } from './noticeStrip';

// The strip a browser that keeps no site storage shows: plans live in memory only, so
// they last until the page closes or reloads, and an export keeps a copy. It shows on
// every load in such a browser, since nothing can record that it was closed.

interface StorageNoticeProps {
  onClose: (event: MouseEvent<HTMLButtonElement>) => void;
}

export function StorageNotice({ onClose }: StorageNoticeProps) {
  const { t } = useTranslation();
  const messageId = useId();
  return (
    <div className={`${STRIP_LAYOUT} border-warn bg-warn-soft`}>
      <HardDrive
        size={16}
        strokeWidth={2}
        aria-hidden
        className="shrink-0 text-warn"
      />
      <p id={messageId} className="min-w-0 flex-1 basis-40 text-ink">
        {t('web.storage.unavailable')}
      </p>
      <button
        type="button"
        onClick={onClose}
        aria-describedby={messageId}
        className={`${NOTICE_ACTION} ${TARGET_SIZE} ${FOCUS_RING}`}
      >
        {t('action.close')}
      </button>
    </div>
  );
}
