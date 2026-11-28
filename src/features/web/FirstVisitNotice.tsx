import { ExternalLink, Info } from 'lucide-react';
import type { MouseEvent } from 'react';
import { useTranslation } from '@/features/shell/useTranslation';
import { FOCUS_RING } from '@/lib/ui/focus';
import { TARGET_SIZE } from '@/lib/ui/target';
import type { InstallTarget } from '@/lib/web/installTarget';
import { EXTENSION_DOWNLOAD } from './extensionDownload';
import { STRIP_LAYOUT } from '@/lib/ui/strip';
import { NOTICE_ACTION } from './noticeStrip';

// The strip a first visit shows once (ADR-0080): that KCP is not affiliated with KMITL,
// that plans stay in this browser and belong deleted on a shared computer, and, only in a
// browser that can install the extension, what the extension adds, with a link to the
// landing download section. Where the browser keeps no plans the storage line is left
// out, since the storage notice already said what happens to them.

interface FirstVisitNoticeProps {
  installTarget: InstallTarget | null;
  storageAvailable: boolean;
  onClose: (event: MouseEvent<HTMLButtonElement>) => void;
}

export function FirstVisitNotice({
  installTarget,
  storageAvailable,
  onClose,
}: FirstVisitNoticeProps) {
  const { t, language } = useTranslation();
  const installLabel = t('web.menu.install');
  return (
    <div className={`${STRIP_LAYOUT} border-border bg-surface-alt`}>
      <Info
        size={16}
        strokeWidth={2}
        aria-hidden
        className="shrink-0 self-start text-ink-soft"
      />
      <div className="min-w-0 flex-1 basis-60 space-y-1 text-ink">
        <p>{t('web.disclaimer')}</p>
        {storageAvailable ? <p>{t('web.notice.storage')}</p> : null}
        {installTarget === null ? null : <p>{t('web.notice.install')}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {installTarget === null ? null : (
          <a
            href={EXTENSION_DOWNLOAD[language]}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${installLabel} ${t('block.opensNewTab')}`}
            className={`${NOTICE_ACTION} gap-1.5 ${TARGET_SIZE} ${FOCUS_RING}`}
          >
            <ExternalLink size={14} strokeWidth={2} aria-hidden />
            {installLabel}
          </a>
        )}
        <button
          type="button"
          onClick={onClose}
          className={`${NOTICE_ACTION} ${TARGET_SIZE} ${FOCUS_RING}`}
        >
          {t('action.close')}
        </button>
      </div>
    </div>
  );
}
