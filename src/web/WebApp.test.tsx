import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { uiStore } from '@/features/shell/uiStore';
import { planStore } from '@/features/plans/planStore';
import {
  initialOnboardingData,
  onboardingStore,
} from '@/features/onboarding/onboardingStore';
import type { CoreSend } from '@/lib/messaging/envelope';
import { emptyRoot } from '@/lib/storage/repo';
import type { PrefsRepository } from '@/lib/storage/prefs';
import { makePlan, makePlanEntry } from '../../tests/support/domain-builders';
import { fakeOnboardingDeps } from '../../tests/support/onboardingDeps';
import { fakePlanDeps } from '../../tests/support/planDeps';
import { fakeSearchDeps } from '../../tests/support/searchDeps';
import { WebApp } from './WebApp';

function noopPrefs(): PrefsRepository {
  return {
    load: () => Promise.resolve(null),
    save: () => Promise.resolve(),
  };
}

afterEach(() => {
  cleanup();
  act(() => {
    uiStore.getState().close();
  });
  onboardingStore.setState(initialOnboardingData());
  planStore.setState({ loaded: false });
});

function renderWebApp(
  overrides: { send?: CoreSend; plans?: ReturnType<typeof fakePlanDeps> } = {},
): void {
  const search = fakeSearchDeps();
  render(
    <WebApp
      prefs={noopPrefs()}
      plans={overrides.plans ?? fakePlanDeps()}
      search={{ ...search, send: overrides.send ?? search.send }}
      onboarding={fakeOnboardingDeps()}
      storageAvailable
    />,
  );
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

  it('shows Beta where the extension shows its version', () => {
    renderWebApp();
    expect(screen.getAllByText('KCP บนเว็บ รุ่น Beta').length).toBeGreaterThan(0);
    expect(screen.queryByText(/^v\d/)).not.toBeInTheDocument();
  });

  it('checks the stored plan once it has loaded', async () => {
    const send = vi.fn(() => new Promise<never>(() => undefined));
    const entry = makePlanEntry({
      sourceQuery: {
        endpoint: 'get-teach-table-show',
        params: {
          mode: 'by_subject_owner_id',
          selected_year: '2569',
          selected_semester: '1',
          selected_faculty: '01',
          search_all_faculty: 'false',
          selected_subject_owner_id: '32',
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
    // The fake answers no message, so the check stays in flight; the test reads only
    // what was asked. The cast fits one recording fake to the generic send.
    renderWebApp({ send: send as unknown as CoreSend, plans });
    await waitFor(() => {
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'teachTable/query' }),
      );
    });
  });
});
