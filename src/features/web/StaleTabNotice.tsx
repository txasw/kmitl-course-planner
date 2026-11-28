import { RefreshCw } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from '@/features/shell/useTranslation';
import { FOCUS_RING } from '@/lib/ui/focus';
import { TARGET_SIZE } from '@/lib/ui/target';
import { NOTICE_ACTION, NOTICE_STRIP } from './noticeStrip';

// The one notice a stale web tab shows: a newer build owns the plans, so this tab's
// edits can no longer be saved, and a reload loads the build the site now serves. It is
// an alert, since it appears while the student works and every later edit would be
// lost, and it has no close, since nothing but a reload ends the state. The web notices
// show it while the stale tab store says so.

interface StaleTabNoticeProps {
  /** Reloads the page. */
  onReload: () => void;
}

export function StaleTabNotice({ onReload }: StaleTabNoticeProps) {
  const { t } = useTranslation();
  const messageId = useId();
  return (
    <div role="alert" className={`${NOTICE_STRIP} border-warn bg-warn-soft`}>
      <RefreshCw
        size={16}
        strokeWidth={2}
        aria-hidden
        className="shrink-0 text-warn"
      />
      <p id={messageId} className="min-w-0 flex-1 basis-40 text-ink">
        {t('web.staleTab.body')}
      </p>
      <button
        type="button"
        onClick={onReload}
        aria-describedby={messageId}
        className={`${NOTICE_ACTION} ${TARGET_SIZE} ${FOCUS_RING}`}
      >
        {t('web.staleTab.reload')}
      </button>
    </div>
  );
}
