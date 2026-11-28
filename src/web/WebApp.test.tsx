import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { uiStore } from '@/features/shell/uiStore';
import { planStore } from '@/features/plans/planStore';
import { revalidationStore } from '@/features/plans/revalidationStore';
import {
  initialOnboardingData,
  onboardingStore,
} from '@/features/onboarding/onboardingStore';
import type { NormalizedCatalog } from '@/lib/domain/normalize';
import type { CoreSend } from '@/lib/messaging/envelope';
import { emptyRoot } from '@/lib/storage/repo';
import type { PrefsRepository } from '@/lib/storage/prefs';
import { ok } from '@/lib/utils/result';
import {
  makeCourse,
  makeMeeting,
  makePlan,
  makePlanEntry,
  makeSection,
  makeSnapshot,
} from '../../tests/support/domain-builders';
import { fakeOnboardingDeps } from '../../tests/support/onboardingDeps';
import { fakePlanDeps } from '../../tests/support/planDeps';
import {
  fakeSearchDeps,
  teachTableResult,
} from '../../tests/support/searchDeps';
import { installViewport } from '../../tests/support/viewport';
import type { InstallTarget } from '@/lib/web/installTarget';
import { staleTabStore } from '@/features/web/staleTabStore';
import type { NoticeRepository } from '@/features/web/noticeRecord';
import { WebApp } from './WebApp';

// A first visit notice the student closed before, so the panel shows no strip.
function closedNotices(): NoticeRepository {
  return {
    firstVisitClosed: () => Promise.resolve(true),
    closeFirstVisit: () => Promise.resolve(),
  };
}

function noopPrefs(): PrefsRepository {
  return {
    load: () => Promise.resolve(null),
    save: () => Promise.resolve(),
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  act(() => {
    uiStore.getState().close();
    uiStore.getState().setLanguage('th');
    uiStore.getState().setSuggestObjective('coverAll');
    staleTabStore.setState({ stale: false });
  });
  onboardingStore.setState(initialOnboardingData());
  planStore.setState({ loaded: false });
  revalidationStore.setState({
    runs: {},
    updatesOpen: false,
    pendingOpen: null,
  });
});

function renderWebApp(
  overrides: {
    send?: CoreSend;
    plans?: ReturnType<typeof fakePlanDeps>;
    installTarget?: InstallTarget | null;
    prefs?: PrefsRepository;
    reload?: () => void;
    notices?: NoticeRepository;
  } = {},
): void {
  const search = fakeSearchDeps();
  render(
    <WebApp
      prefs={overrides.prefs ?? noopPrefs()}
      plans={overrides.plans ?? fakePlanDeps()}
      search={{ ...search, send: overrides.send ?? search.send }}
      onboarding={fakeOnboardingDeps()}
      storageAvailable
      installTarget={overrides.installTarget ?? null}
      reload={overrides.reload ?? vi.fn()}
      notices={overrides.notices ?? closedNotices()}
    />,
  );
}

// A stored plan holding one section, as the web app loads it from its repository.
function storedPlan(): ReturnType<typeof fakePlanDeps> {
  const entry = makePlanEntry({
    snapshot: makeSnapshot({
      teachTableId: 't1',
      subjectId: '90000001',
      section: '901',
    }),
    sourceQuery: {
      endpoint: 'get-teach-table-show',
      params: {
        mode: 'by_subject_id',
        selected_year: '2569',
        selected_semester: '1',
        search_all_faculty: 'true',
        search_all_department: 'true',
        search_all_curriculum: 'true',
        search_all_class_year: 'true',
        selected_subject_id: '90000001',
      },
    },
  });
  const plan = makePlan({ entries: [entry] });
  const plans = fakePlanDeps();
  plans.repo.load = () =>
    Promise.resolve({
      status: 'ok',
      root: { ...emptyRoot(), plans: [plan], activePlanId: plan.id },
    });
  return plans;
}

// The upstream moved the stored section to a later start, a change worth a review.
function movedCatalog(): NormalizedCatalog {
  const section = makeSection({
    teachTableId: 't1',
    subjectId: '90000001',
    section: '901',
    meetings: [makeMeeting({ startMin: 600, endMin: 780 })],
  });
  return {
    courses: [makeCourse({ subjectId: '90000001', sections: [section] })],
    duplicateCount: 0,
    multiMeetingCount: 0,
    warnings: [],
  };
}

describe('WebApp', () => {
  it('opens the panel at boot as the page, with no launcher and no close', () => {
    renderWebApp();
    expect(uiStore.getState().isOpen).toBe(true);
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', {
        name: 'เปิด KCP: Course Planner for KMITL',
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'ปิด' }),
    ).not.toBeInTheDocument();
  });

  it('shows Beta in the header and its overflow menu where the extension shows its version', () => {
    renderWebApp();
    expect(screen.getByText('Beta')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'ตัวเลือกเพิ่มเติม' }));
    expect(screen.getByText('KCP Beta')).toBeInTheDocument();
    expect(screen.queryByText(/^v\d/)).not.toBeInTheDocument();
  });

  it('keeps the language the page seeded when no preferences are stored', async () => {
    uiStore.getState().setLanguage('en');
    const load = vi.fn(() => Promise.resolve(null));
    renderWebApp({ prefs: { load, save: () => Promise.resolve() } });
    await waitFor(() => {
      expect(load).toHaveBeenCalled();
    });
    await act(() => Promise.resolve());
    expect(uiStore.getState().language).toBe('en');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'KCP web version, Beta',
    );
  });

  it('stores the seeded language with the first preference changed', async () => {
    uiStore.getState().setLanguage('en');
    const save = vi.fn<PrefsRepository['save']>(() => Promise.resolve());
    const load = vi.fn(() => Promise.resolve(null));
    renderWebApp({ prefs: { load, save } });
    await waitFor(() => {
      expect(load).toHaveBeenCalled();
    });
    await act(() => Promise.resolve());
    expect(save).not.toHaveBeenCalled();
    act(() => {
      uiStore.getState().setSuggestObjective('maxCredits');
    });
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        language: 'en',
        suggestObjective: 'maxCredits',
      }),
    );
  });

  it('lets a stored language choice win over the page seed', async () => {
    uiStore.getState().setLanguage('en');
    renderWebApp({
      prefs: {
        load: () => Promise.resolve({ schemaVersion: 1, language: 'th' }),
        save: () => Promise.resolve(),
      },
    });
    await waitFor(() => {
      expect(uiStore.getState().language).toBe('th');
    });
  });

  it('asks a stale tab to reload under the header', () => {
    const reload = vi.fn();
    renderWebApp({ reload });
    expect(
      screen.queryByRole('button', { name: 'โหลดหน้าใหม่' }),
    ).not.toBeInTheDocument();
    act(() => {
      staleTabStore.getState().markStale();
    });
    fireEvent.click(screen.getByRole('button', { name: 'โหลดหน้าใหม่' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('shows the first visit notice under the header and records its close', async () => {
    const closeFirstVisit = vi.fn(() => Promise.resolve());
    renderWebApp({
      installTarget: 'chromium',
      notices: {
        firstVisitClosed: () => Promise.resolve(false),
        closeFirstVisit,
      },
    });
    const disclaimer = await screen.findByText(
      /^KCP: Course Planner for KMITL เป็นโครงการอิสระ/,
    );
    expect(
      screen.getByText(/^ติดตั้งส่วนขยาย KCP ในเบราว์เซอร์นี้/),
    ).toBeInTheDocument();
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(disclaimer, screen.getByRole('main'))).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'ปิด' }));
    expect(closeFirstVisit).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByText(/^KCP: Course Planner for KMITL เป็นโครงการอิสระ/),
    ).not.toBeInTheDocument();
  });

  it('offers the extension download and the disclaimer in the overflow menu', () => {
    renderWebApp({ installTarget: 'chromium' });
    fireEvent.click(screen.getByRole('button', { name: 'ตัวเลือกเพิ่มเติม' }));
    expect(
      screen.getByRole('menuitem', {
        name: 'ติดตั้งส่วนขยาย (เปิดในแท็บใหม่)',
      }),
    ).toHaveAttribute('href', '/#download');
    expect(
      screen.getByText(/^KCP: Course Planner for KMITL เป็นโครงการอิสระ/),
    ).toBeInTheDocument();
  });

  it('names the download link as about the extension where it cannot install', () => {
    renderWebApp();
    fireEvent.click(screen.getByRole('button', { name: 'ตัวเลือกเพิ่มเติม' }));
    expect(
      screen.getByRole('menuitem', {
        name: 'เกี่ยวกับส่วนขยาย KCP (เปิดในแท็บใหม่)',
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: /ติดตั้งส่วนขยาย/ }),
    ).not.toBeInTheDocument();
  });

  it('checks the stored plan once it has loaded and opens the updates dialog on a change', async () => {
    // Only the plan check is answered; every other request stays in flight, so the
    // search form never receives a reply shaped for another message. The cast fits
    // one recording fake to the generic send.
    // A desktop width, where the grid the dialog points to is in view.
    installViewport(1366);
    const send = vi.fn((message: { type: string }) =>
      message.type === 'teachTable/query'
        ? Promise.resolve(ok(teachTableResult(movedCatalog())))
        : new Promise<never>(() => undefined),
    );
    renderWebApp({ send: send as unknown as CoreSend, plans: storedPlan() });
    expect(
      await screen.findByRole(
        'dialog',
        { name: 'ข้อมูลในตารางมีการเปลี่ยนแปลง' },
        { timeout: 3000 },
      ),
    ).toBeInTheDocument();
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'teachTable/query' }),
    );
    expect(planStore.getState().entries[0]?.verifyStatus).toBe('changed');
  });
});
