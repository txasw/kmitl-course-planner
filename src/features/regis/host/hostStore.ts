// What the read only observer last saw on the pre registration page (ADR-0077), in
// memory only: its health, the latest healthy observation, and the prerequisite ids the
// grade not announced dialog named for each planned subject. The conditional ids outlive
// the dialog and the subject reaching the list until the page reloads, since only the
// dialog says so. On regular registration it also holds whether the page last showed its
// registered summary (ADR-0081), where Add for me never runs. Nothing here is stored,
// logged, or sent.

import { createStore } from 'zustand/vanilla';
import type { ObservedPage } from '@/lib/regis/observedRow';
import type { Term } from '@/lib/routing/academicTerms';
import {
  INITIAL_HEALTH,
  nextHealth,
  recheckHealth,
  type Gate,
  type ObserverHealth,
} from '@/lib/regis/observerHealth';
import type { PageReading } from './hostDom';

export interface HostState {
  health: ObserverHealth;
  page: ObservedPage | null;
  /**
   * The term the page header last showed in this document. The host fixes the term when
   * the page mounts, so it outlives a later reading that drifts or degrades, and the helper
   * keeps following it; leaving the page forgets it.
   */
  term: Term | null;
  /**
   * The term a page header last showed in this document, kept when the student leaves the
   * page. It is only a hint for the helper's fallback when the term cannot be read, never
   * proof of the term a page shows now.
   */
  lastTerm: Term | null;
  /**
   * Whether the wait for the page term ran out on this page, so the helper stops waiting
   * for it and falls back to the active plan, labelled with its own term.
   */
  termWaitOver: boolean;
  /**
   * Whether the usual wait for the page term has passed on this page. A page still empty
   * then, as a slow page at the registrar's busiest time is, keeps the helper waiting: the
   * wait runs out only once a reading finds the panel with no term in the header, or at
   * the longer ceiling for a page that never shows one.
   */
  termWaitDue: boolean;
  conditional: Readonly<Record<string, readonly string[]>>;
  /**
   * Whether the latest reading found the regular registration summary, where each add or
   * change takes effect at once, so Add for me says why it does not run there.
   */
  registered: boolean;
  /** How many times the student asked for the page to be read again. */
  checks: number;
  record: (gate: Gate, reading: PageReading) => void;
  /** Read the page again now, as the helper's Check again asks; a drift off reads anew. */
  recheck: () => void;
  /**
   * Start the reading over, as a new planned set or a Check again does: the page is
   * dropped and a health short of off starts again, while the term the header showed stays.
   */
  restart: () => void;
  /**
   * The usual wait for the page term has passed: it runs out now if the page shows its
   * panel with no term, or at the first reading that does.
   */
  dueTermWait: () => void;
  /** End the wait for the page term on this page, panel or not. */
  endTermWait: () => void;
  /**
   * Forget the page and its term when the student leaves it, keeping the term as a hint;
   * an off state lasts the document, except an untested build, since a build's trust is
   * read per companion page (ADR-0081) and the next page reads it anew.
   */
  leave: () => void;
}

export const hostStore = createStore<HostState>()((set, get) => ({
  health: INITIAL_HEALTH,
  page: null,
  term: null,
  lastTerm: null,
  termWaitOver: false,
  termWaitDue: false,
  conditional: {},
  registered: false,
  checks: 0,
  recheck: () => {
    set({ checks: get().checks + 1, health: recheckHealth(get().health) });
  },
  record: (gate, reading) => {
    const health = nextHealth(get().health, gate, reading.reading);
    const seen =
      reading.reading === 'ok'
        ? reading.observation.term
        : reading.reading === 'summary'
          ? reading.term
          : undefined;
    // A surrogate session is not the student's own registration, so its term is dropped.
    const term = gate.surrogate ? null : (seen ?? get().term);
    const lastTerm = term ?? get().lastTerm;
    const registered = !gate.surrogate && reading.reading === 'summary';
    // A panel with no term in the header once the usual wait passed: the term is not coming.
    if (get().termWaitDue && seen !== undefined && term === null) {
      get().endTermWait();
    }
    if (health.status !== 'healthy' || reading.reading !== 'ok') {
      set({ health, term, lastTerm, registered, page: null });
      return;
    }
    const { observation } = reading;
    const subjectId = observation.card?.subjectId ?? null;
    const conditional =
      observation.dialog?.kind === 'gradeNotAnnounced' && subjectId !== null
        ? {
            ...get().conditional,
            [subjectId]: observation.dialog.prerequisites,
          }
        : get().conditional;
    set({
      health,
      term,
      lastTerm,
      conditional,
      registered,
      page: { observation, conditional },
    });
  },
  restart: () => {
    const { health } = get();
    set({
      page: null,
      registered: false,
      health: health.status === 'off' ? health : INITIAL_HEALTH,
    });
  },
  dueTermWait: () => {
    set({ termWaitDue: true });
    if ((get().page !== null || get().registered) && get().term === null) {
      get().endTermWait();
    }
  },
  endTermWait: () => {
    if (!get().termWaitOver) set({ termWaitOver: true });
  },
  leave: () => {
    const { health } = get();
    if (health.status === 'off' && health.reason === 'untestedBuild') {
      set({ health: INITIAL_HEALTH });
    }
    get().restart();
    set({ term: null, termWaitOver: false, termWaitDue: false });
  },
}));
