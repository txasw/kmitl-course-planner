import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import { useStore } from 'zustand';
import { PLAN_SWITCHER_TRIGGER_ID } from '@/features/plans/autosaveStore';
import { onboardingStore } from '@/features/onboarding/onboardingStore';
import { focusFirst } from '@/features/shell/restoreFocus';
import { uiStore } from '@/features/shell/uiStore';
import { activeElementWithin, rootOf } from '@/features/shell/useFocusTrap';
import { TOUR_VERSION } from '@/lib/onboarding/tour';
import type { InstallTarget } from '@/lib/web/installTarget';
import { FirstVisitNotice } from './FirstVisitNotice';
import type { NoticeRepository } from './noticeRecord';
import { StaleTabNotice } from './StaleTabNotice';
import { staleTabStore } from './staleTabStore';
import { statusStore } from '@/features/shell/statusStore';
import { createTranslator } from '@/lib/i18n/t';
import { StorageNotice } from './StorageNotice';

// The web notices under the panel header, one strip at a time so a phone keeps its room
// for the plan. A stale tab's reload notice comes first and alone, since nothing else
// matters once edits cannot be saved; it appears while the student works, so the status
// announcer says its sentence once as it appears. Otherwise a browser that keeps no plans shows the
// storage notice until it is closed, and then the first visit notice shows until it is
// closed, once and never again.
//
// The first visit notice waits while the product tour is open or still due to start on
// its own, so it never lands on a panel the tour is about to measure, and it stays away
// from the export page, whose stage is for the poster. Closing a notice whose button held
// focus moves focus to the plan switcher, as the save failure strip does, so it never
// falls to the page body.

interface WebNoticesProps {
  notices: NoticeRepository;
  storageAvailable: boolean;
  installTarget: InstallTarget | null;
  onReload: () => void;
}

type FirstVisit = 'loading' | 'open' | 'closed';

function useFirstVisit(notices: NoticeRepository) {
  const [state, setState] = useState<FirstVisit>('loading');
  useEffect(() => {
    let cancelled = false;
    notices.firstVisitClosed().then(
      (closed) => {
        if (!cancelled) setState(closed ? 'closed' : 'open');
      },
      () => {
        if (!cancelled) setState('open');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [notices]);
  const close = useCallback(() => {
    setState('closed');
    // A failed write only means the notice shows once more on the next visit.
    notices.closeFirstVisit(new Date().toISOString()).catch(() => undefined);
  }, [notices]);
  return { open: state === 'open', close };
}

/** Whether the panel is free for the first visit notice: no tour now or due, no export. */
function usePanelQuiet(): boolean {
  const editing = useStore(uiStore, (state) => state.viewMode === 'edit');
  const tourOpen = useStore(onboardingStore, (state) => state.tourOpen);
  const tourDue = useStore(
    onboardingStore,
    (state) =>
      !state.loaded ||
      (!state.tourStarted &&
        (state.record.tourSeen?.version ?? 0) < TOUR_VERSION),
  );
  return editing && !tourOpen && !tourDue;
}

export function WebNotices({
  notices,
  storageAvailable,
  installTarget,
  onReload,
}: WebNoticesProps) {
  const stale = useStore(staleTabStore, (state) => state.stale);
  const [storageClosed, setStorageClosed] = useState(false);
  const firstVisit = useFirstVisit(notices);
  const quiet = usePanelQuiet();
  const handoff = useRef<Document | ShadowRoot | null>(null);

  useEffect(() => {
    if (!stale) return;
    const t = createTranslator(uiStore.getState().language);
    statusStore.getState().say(t('web.staleTab.body'));
  }, [stale]);

  const noteFocus = (event: MouseEvent<HTMLButtonElement>): void => {
    const button = event.currentTarget;
    handoff.current =
      activeElementWithin(button) === button ? rootOf(button) : null;
  };

  const shown = stale
    ? 'stale'
    : !storageAvailable && !storageClosed
      ? 'storage'
      : firstVisit.open && quiet
        ? 'firstVisit'
        : null;

  useLayoutEffect(() => {
    const root = handoff.current;
    if (root === null) return;
    handoff.current = null;
    focusFirst([root.getElementById(PLAN_SWITCHER_TRIGGER_ID)], {
      preventScroll: true,
    });
  }, [shown]);

  if (shown === 'stale') return <StaleTabNotice onReload={onReload} />;
  if (shown === 'storage') {
    return (
      <StorageNotice
        onClose={(event) => {
          noteFocus(event);
          setStorageClosed(true);
        }}
      />
    );
  }
  if (shown === 'firstVisit') {
    return (
      <FirstVisitNotice
        installTarget={installTarget}
        storageAvailable={storageAvailable}
        onClose={(event) => {
          noteFocus(event);
          firstVisit.close();
        }}
      />
    );
  }
  return null;
}
