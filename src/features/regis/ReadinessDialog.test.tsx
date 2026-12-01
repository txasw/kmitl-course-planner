import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { toSnapshot } from '@/lib/planner/transaction';
import { planStore } from '@/features/plans/planStore';
import { SearchDepsProvider } from '@/features/search/SearchDepsContext';
import { PanelPortalContext } from '@/features/shell/PanelPortalContext';
import { planMenuSlotStore } from '@/features/shell/planMenuSlotStore';
import type { TypedSend } from '@/lib/messaging/sendTyped';
import {
  makeCourse,
  makePlan,
  makePlanEntry,
  makeSection,
} from '../../../tests/support/domain-builders';
import { INITIAL_HEALTH } from '@/lib/regis/observerHealth';
import { hostStore } from './host/hostStore';
import { ReadinessLayer } from './ReadinessDialog';
import { regisStore } from './regisStore';

// The readiness layer fills the plan menu slot while it is mounted, so the shared plan
// menu offers Prepare for registration without importing the helper, and empties it on
// unmount, so the menu shows no item where the helper is gone. On a registration page the
// card never prepares itself: on the two companion pages it points to the helper's press
// while the helper offers it, and elsewhere it says why and names the course search page.

const COURSE = makeCourse({
  subjectId: '01476107',
  sections: [makeSection({ teachTableId: 'T1', subjectId: '01476107' })],
});
const PLAN = makePlan({
  entries: [
    makePlanEntry({
      snapshot: toSnapshot(COURSE, COURSE.sections[0] ?? makeSection()),
    }),
  ],
});

// Opening the card must send nothing, so the send only counts.
let sends = 0;
const send: TypedSend = () => {
  sends += 1;
  return new Promise<never>(() => undefined);
};

function renderLayer() {
  render(
    <SearchDepsProvider
      value={{
        send,
        repo: {
          load: () => Promise.resolve(null),
          save: () => Promise.resolve(),
        },
      }}
    >
      <PanelPortalContext.Provider value={document.body}>
        <ReadinessLayer />
      </PanelPortalContext.Provider>
    </SearchDepsProvider>,
  );
}

beforeEach(() => {
  window.location.hash = '#/pre_registration';
  act(() => {
    planStore.getState().hydrate([PLAN]);
    planStore.getState().setActivePlan(PLAN.id);
  });
  regisStore.setState({
    kits: [],
    choices: [],
    run: { status: 'idle' },
    readinessOpen: false,
  });
  sends = 0;
});

afterEach(() => {
  cleanup();
  regisStore.setState({ readinessOpen: false });
  hostStore.setState({
    health: INITIAL_HEALTH,
    page: null,
    term: null,
    termWaitOver: false,
  });
  window.location.hash = '';
});

function openCard(): HTMLElement {
  renderLayer();
  act(() => {
    regisStore.getState().setReadinessOpen(true);
  });
  return screen.getByRole('dialog');
}

describe('the readiness layer', () => {
  it('fills the plan menu slot with the prepare card while it is mounted', () => {
    expect(planMenuSlotStore.getState().prepareRegistration).toBeNull();
    renderLayer();
    const prepare = planMenuSlotStore.getState().prepareRegistration;
    expect(prepare).not.toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => {
      prepare?.();
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    cleanup();
    expect(planMenuSlotStore.getState().prepareRegistration).toBeNull();
    expect(sends).toBe(0);
  });
});

describe('the prepare card on the registration pages', () => {
  const PRESS = 'เตรียมลงทะเบียน';

  for (const hash of ['#/pre_registration', '#/registration']) {
    it(`points to the helper's press on ${hash} and holds its own`, () => {
      window.location.hash = hash;
      hostStore.setState({
        health: { status: 'healthy' },
        term: { year: '2569', semester: '1' },
      });
      const dialog = openCard();
      expect(dialog).toHaveTextContent(
        'หน้านี้เตรียมข้อมูลได้จากเช็กลิสต์ ปิดตารางแล้วกด เตรียมข้อมูล ในเช็กลิสต์',
      );
      expect(screen.getByRole('button', { name: PRESS })).toBeDisabled();
      expect(sends).toBe(0);
    });
  }

  it('names the course search page where the helper offers no press', () => {
    window.location.hash = '#/registration_queue';
    const dialog = openCard();
    expect(dialog).toHaveTextContent(
      'เตรียมข้อมูลจากตารางในหน้าลงทะเบียนไม่ได้ เปิดหน้าค้นหารายวิชาแล้วเตรียมที่หน้านั้น',
    );
    expect(screen.getByRole('button', { name: PRESS })).toBeDisabled();
    expect(sends).toBe(0);
  });
});
