import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { PLAN_SWITCHER_TRIGGER_ID } from '@/features/plans/autosaveStore';
import {
  initialOnboardingData,
  onboardingStore,
} from '@/features/onboarding/onboardingStore';
import { uiStore } from '@/features/shell/uiStore';
import { TOUR_VERSION } from '@/lib/onboarding/tour';
import type { InstallTarget } from '@/lib/web/installTarget';
import type { NoticeRepository } from './noticeRecord';
import { statusStore } from '@/features/shell/statusStore';
import { staleTabStore } from './staleTabStore';
import { WebNotices } from './WebNotices';

const DISCLAIMER = /^KCP: Course Planner for KMITL เป็นโครงการอิสระ/;
const STORAGE_LINE =
  'ตารางบันทึกไว้ในเบราว์เซอร์นี้ หากใช้คอมพิวเตอร์ร่วมกับผู้อื่น ให้ลบตารางก่อนออก';
const INSTALL_LINE = /^ติดตั้งส่วนขยาย KCP ในเบราว์เซอร์นี้/;
const UNAVAILABLE = /^เบราว์เซอร์นี้ไม่อนุญาตให้ KCP เก็บตารางไว้/;

function fakeNotices(
  closed = false,
  closeFirstVisit: NoticeRepository['closeFirstVisit'] = () =>
    Promise.resolve(),
): NoticeRepository {
  return {
    firstVisitClosed: () => Promise.resolve(closed),
    closeFirstVisit,
  };
}

// The onboarding record has been read and names a finished tour of this version.
function tourDone(): void {
  onboardingStore.setState({
    loaded: true,
    record: {
      schemaVersion: 1,
      tourSeen: {
        version: TOUR_VERSION,
        outcome: 'completed',
        at: '2026-11-29T03:00:00.000Z',
      },
    },
  });
}

interface Options {
  notices?: NoticeRepository;
  storageAvailable?: boolean;
  installTarget?: InstallTarget | null;
}

async function renderNotices(options: Options = {}): Promise<void> {
  render(
    <WebNotices
      notices={options.notices ?? fakeNotices()}
      storageAvailable={options.storageAvailable ?? true}
      installTarget={options.installTarget ?? null}
      onReload={vi.fn()}
    />,
  );
  // Let the notice record read settle.
  await act(() => Promise.resolve());
}

function close(): void {
  fireEvent.click(screen.getByRole('button', { name: 'ปิด' }));
}

afterEach(() => {
  cleanup();
  act(() => {
    onboardingStore.setState(initialOnboardingData());
    staleTabStore.setState({ stale: false });
    uiStore.getState().setViewMode('edit');
  });
});

describe('WebNotices first visit notice', () => {
  it('states the disclaimer and the storage line once the tour is done', async () => {
    tourDone();
    await renderNotices();
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
    expect(screen.getByText(STORAGE_LINE)).toBeInTheDocument();
    expect(screen.queryByText(INSTALL_LINE)).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('asks to install only in a browser that can install the extension', async () => {
    tourDone();
    await renderNotices({ installTarget: 'firefox' });
    expect(screen.getByText(INSTALL_LINE)).toBeInTheDocument();
    const link = screen.getByRole('link', {
      name: 'ติดตั้งส่วนขยาย (เปิดในแท็บใหม่)',
    });
    expect(link).toHaveAttribute('href', '/#download');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('waits while the onboarding record is unread or the tour is due', async () => {
    await renderNotices();
    expect(screen.queryByText(DISCLAIMER)).not.toBeInTheDocument();
    act(() => {
      onboardingStore.setState({ loaded: true });
    });
    expect(screen.queryByText(DISCLAIMER)).not.toBeInTheDocument();
    act(() => {
      onboardingStore.getState().startTour();
    });
    expect(screen.queryByText(DISCLAIMER)).not.toBeInTheDocument();
    act(() => {
      onboardingStore.getState().endTour();
    });
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
  });

  it('stays away during a replayed tour and on the export page', async () => {
    tourDone();
    await renderNotices();
    act(() => {
      onboardingStore.getState().startTour();
    });
    expect(screen.queryByText(DISCLAIMER)).not.toBeInTheDocument();
    act(() => {
      onboardingStore.getState().endTour();
      uiStore.getState().setViewMode('preview');
    });
    expect(screen.queryByText(DISCLAIMER)).not.toBeInTheDocument();
    act(() => {
      uiStore.getState().setViewMode('edit');
    });
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
  });

  it('records the close and never shows again', async () => {
    tourDone();
    const closeFirstVisit = vi.fn<NoticeRepository['closeFirstVisit']>(() =>
      Promise.resolve(),
    );
    await renderNotices({ notices: fakeNotices(false, closeFirstVisit) });
    close();
    expect(screen.queryByText(DISCLAIMER)).not.toBeInTheDocument();
    expect(closeFirstVisit).toHaveBeenCalledTimes(1);
    const at = closeFirstVisit.mock.calls[0]?.[0] ?? '';
    expect(Number.isNaN(Date.parse(at))).toBe(false);
    cleanup();
    await renderNotices({ notices: fakeNotices(true) });
    expect(screen.queryByText(DISCLAIMER)).not.toBeInTheDocument();
  });

  it('shows again on a later visit when the record read fails', async () => {
    tourDone();
    await renderNotices({
      notices: {
        firstVisitClosed: () => Promise.reject(new Error('unreadable')),
        closeFirstVisit: () => Promise.resolve(),
      },
    });
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
  });

  it('moves focus to the plan switcher when its close held focus', async () => {
    tourDone();
    const switcher = document.createElement('button');
    switcher.id = PLAN_SWITCHER_TRIGGER_ID;
    document.body.append(switcher);
    await renderNotices();
    screen.getByRole('button', { name: 'ปิด' }).focus();
    close();
    expect(switcher).toHaveFocus();
    switcher.remove();
  });
});

describe('WebNotices storage and stale tab notices', () => {
  it('shows the storage notice first where the browser keeps no plans', async () => {
    tourDone();
    await renderNotices({ storageAvailable: false });
    expect(screen.getByText(UNAVAILABLE)).toBeInTheDocument();
    expect(screen.queryByText(DISCLAIMER)).not.toBeInTheDocument();
    close();
    expect(screen.queryByText(UNAVAILABLE)).not.toBeInTheDocument();
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
    expect(screen.queryByText(STORAGE_LINE)).not.toBeInTheDocument();
  });

  it('keeps the storage notice through the tour, so the tour never meets a moving strip', async () => {
    await renderNotices({ storageAvailable: false });
    act(() => {
      onboardingStore.setState({ loaded: true });
      onboardingStore.getState().startTour();
    });
    expect(screen.getByText(UNAVAILABLE)).toBeInTheDocument();
  });

  it('shows the reload notice alone once the tab is stale', async () => {
    tourDone();
    await renderNotices({ storageAvailable: false, installTarget: 'chromium' });
    act(() => {
      staleTabStore.getState().markStale();
    });
    expect(
      screen.getByText(
        'KCP เวอร์ชันอื่นเปิดตารางของคุณในเบราว์เซอร์นี้แล้ว หน้านี้จึงบันทึกต่อไม่ได้ โหลดหน้านี้ใหม่เพื่อแก้ไขต่อ',
      ),
    ).toBeInTheDocument();
    expect(statusStore.getState().line?.text).toBe(
      'KCP เวอร์ชันอื่นเปิดตารางของคุณในเบราว์เซอร์นี้แล้ว หน้านี้จึงบันทึกต่อไม่ได้ โหลดหน้านี้ใหม่เพื่อแก้ไขต่อ',
    );
    expect(screen.queryByText(UNAVAILABLE)).not.toBeInTheDocument();
    expect(screen.queryByText(DISCLAIMER)).not.toBeInTheDocument();
  });
});
