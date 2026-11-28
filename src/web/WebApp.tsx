import { useLayoutEffect, useMemo } from 'react';
import type { PrefsRepository } from '@/lib/storage/prefs';
import { ShellChromeContext } from '@/features/shell/ShellChromeContext';
import { Toaster } from '@/features/shell/Toaster';
import { uiStore } from '@/features/shell/uiStore';
import { usePrefsPersistence } from '@/features/shell/usePrefsPersistence';
import {
  usePlanPersistence,
  type PlanPersistenceDeps,
} from '@/features/plans/usePlanPersistence';
import { RevalidationTriggers } from '@/features/plans/RevalidationTriggers';
import {
  SearchDepsProvider,
  type SearchDeps,
} from '@/features/search/SearchDepsContext';
import { SearchBoot } from '@/features/search/SearchBoot';
import {
  useOnboardingPersistence,
  type OnboardingPersistenceDeps,
} from '@/features/onboarding/useOnboardingPersistence';
import { ProductTour } from '@/features/onboarding/ProductTour';
import { useProductTourStart } from '@/features/onboarding/useProductTourStart';
import { WebFrame } from '@/features/web/WebFrame';
import { WebNotices } from '@/features/web/WebNotices';
import type { NoticeRepository } from '@/features/web/noticeRecord';
import type { InstallTarget } from '@/lib/web/installTarget';
import { webChrome } from './webChrome';

interface WebAppProps {
  prefs: PrefsRepository;
  plans: PlanPersistenceDeps;
  search: SearchDeps;
  onboarding: OnboardingPersistenceDeps;
  /** False when the browser keeps no site storage and plans live in memory only. */
  storageAvailable: boolean;
  /** The store this browser can install the extension from, or null for none. */
  installTarget: InstallTarget | null;
  /** Reloads the page, the one way out of a stale tab. */
  reload: () => void;
  /** The record of the notices the student closed. */
  notices: NoticeRepository;
}

// Root component of the web app. The panel is the page, so the root opens it once
// before the first paint and never closes it: revalidation, the product tour, and the
// undo toast all wait on an open panel. It hydrates and persists the language, the plans,
// and the onboarding record through the injected repositories, starts the last search
// load and the revalidation triggers, and provides the search dependencies and the Beta
// chrome, so the shared components stay free of the page binding. Its notices show as
// strips under the panel header. It mounts none of the
// extension's launcher, welcome, worker handshake, registration helper, or diagnostics.
export function WebApp({
  prefs,
  plans,
  search,
  onboarding,
  storageAvailable,
  installTarget,
  reload,
  notices,
}: WebAppProps) {
  usePrefsPersistence(prefs);
  usePlanPersistence(plans);
  useOnboardingPersistence(onboarding);
  useProductTourStart();
  useLayoutEffect(() => {
    uiStore.getState().open();
  }, []);
  const chrome = useMemo(
    () => webChrome(storageAvailable, installTarget),
    [storageAvailable, installTarget],
  );
  return (
    <ShellChromeContext.Provider value={chrome}>
      <SearchDepsProvider value={search}>
        <SearchBoot />
        <RevalidationTriggers />
        <WebFrame
          notices={
            <WebNotices
              notices={notices}
              storageAvailable={storageAvailable}
              installTarget={installTarget}
              onReload={reload}
            />
          }
        >
          <ProductTour record={onboarding.record} />
        </WebFrame>
        <Toaster />
      </SearchDepsProvider>
    </ShellChromeContext.Provider>
  );
}
