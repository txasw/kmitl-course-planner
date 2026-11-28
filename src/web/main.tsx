import '@/lib/zodConfig';
import './style.css';
import { createRoot } from 'react-dom/client';
import { createPrefsRepository } from '@/lib/storage/prefs';
import { createSearchStateRepository } from '@/lib/storage/lastSearch';
import { createPlanRepository } from '@/lib/storage/repo';
import { createOnboardingRepository } from '@/lib/storage/onboarding';
import { openIndexedDbStorage } from '@/lib/storage/indexedDbAdapter';
import { createWriteFence } from '@/lib/storage/writeFence';
import type { InstallRepository } from '@/lib/storage/install';
import { installTarget } from '@/lib/web/installTarget';
import { uiStore } from '@/features/shell/uiStore';
import { reloadPage } from '@/features/shell/hostLocation';
import { createStaleLatch, staleTabStore } from '@/features/web/staleTabStore';
import { createNoticeRepository } from '@/features/web/noticeRecord';
import { seedLanguage } from './languageSeed';
import { createWebSend } from './webSend';
import { WebApp } from './WebApp';

// The web app's entry, the one place that binds the app to the page, as the content
// script is for the extension. It mounts the React app in an open shadow root on the
// page's host element, with the built stylesheet linked inside it as well as in the
// document head, where the browser registers its @property rules. It opens the IndexedDB
// store, stamps this build in the write fence before any plan can be saved, has a fence
// that meets another build after the boot raise the reload notice, builds the
// repositories over the fenced store, and injects the in page send. The web app has no
// install event, so the install record always reads as absent. It reads the user agent
// once, so the menu offers to install the extension only where that can work, and starts
// the panel in the language of the page it opened while no preferences are stored.
const NO_INSTALL: Pick<InstallRepository, 'load'> = {
  load: () => Promise.resolve(null),
};

async function boot(): Promise<void> {
  const host = document.getElementById('kcp-web-host');
  if (host === null) throw new Error('the page has no app host element');
  const shadow = host.attachShadow({ mode: 'open' });
  for (const link of document.head.querySelectorAll<HTMLLinkElement>(
    'link[rel="stylesheet"]',
  )) {
    shadow.append(link.cloneNode());
  }
  const container = document.createElement('div');
  container.id = 'kcp-app';
  shadow.append(container);

  const storage = await openIndexedDbStorage();
  const latch = createStaleLatch(() => {
    staleTabStore.getState().markStale();
  });
  const fence = createWriteFence({
    adapter: storage.adapter,
    appVersion: __KCP_WEB_VERSION__,
    onStale: latch.onStale,
  });
  // A stamp that fails to write leaves the fence open, which is no worse than a store
  // with no fence; the plan saves then report their own failures as usual.
  await fence.stamp().catch(() => undefined);
  latch.finishBoot();
  const { adapter } = fence;
  const onboardingRecord = createOnboardingRepository(adapter);
  // Chromium alone offers the client hints, which the DOM typings leave out.
  const userAgentData: unknown = Reflect.get(navigator, 'userAgentData');

  uiStore.getState().setLanguage(seedLanguage(document.documentElement.lang));
  createRoot(container).render(
    <WebApp
      prefs={createPrefsRepository(adapter)}
      plans={{ repo: createPlanRepository(adapter), adapter }}
      search={{
        send: createWebSend({ adapter }),
        repo: createSearchStateRepository(adapter),
      }}
      onboarding={{ install: NO_INSTALL, record: onboardingRecord }}
      storageAvailable={storage.available}
      installTarget={installTarget({
        userAgent: navigator.userAgent,
        userAgentData,
        maxTouchPoints: navigator.maxTouchPoints,
      })}
      reload={reloadPage}
      notices={createNoticeRepository(adapter)}
    />,
  );
}

void boot();
