// What the registration helper shows, read in one place: the companion view of the plan,
// each subject's status from the page and the fill run, the subject in focus, and the card
// level flags. The page is read only (ADR-0077), so every status here is the page's own,
// or the last one it showed while it cannot be read now.

import { useEffect, useMemo, useRef } from 'react';
import { useStore } from 'zustand';
import type { Plan } from '@/lib/domain/plan';
import type { Checklist, ChecklistRow } from '@/lib/regis/checklist';
import { helperBar, pageStale, type HelperBar } from '@/lib/regis/helperBar';
import type { HelperPlanPick } from '@/lib/regis/helperPlan';
import {
  deriveHelperStatuses,
  doneCount,
  focusOnSettle,
  needsLook,
  pickCurrent,
  sentCount,
  showsHandOff,
  type HelperStatus,
} from '@/lib/regis/helperStatus';
import type { RegistrationKit } from '@/lib/regis/kitSchema';
import type { CompanionRoute } from '@/lib/routing/registrationRoute';
import { canRecheck, type OffReason } from '@/lib/regis/observerHealth';
import { fillStore, type FillRun } from './fill/fillRun';
import { hostStore } from './host/hostStore';
import { helperStore, recordLast, setCurrent } from './helperStore';
import { useCompanionRoute, useCompanionView } from './useCompanion';

export interface HelperModel {
  route: CompanionRoute | null;
  /** Which plan of the page term the helper follows, or why it has none. */
  pick: HelperPlanPick;
  plan: Plan | null;
  /** The fresh kit, the one fill reads, or null. */
  kit: RegistrationKit | null;
  /**
   * A kit past the age limit, or null: display only, for the kit bar and the checklist,
   * which mark what comes from it as older data. Nothing that fills reads it.
   */
  staleKit: RegistrationKit | null;
  checklist: Checklist | null;
  statuses: Readonly<Record<string, HelperStatus>>;
  sent: boolean;
  /** Whether the page cannot be read now, so the statuses are the last known ones. */
  stale: boolean;
  /**
   * Whether Check again can change what KCP reads: always, except once the observer is off
   * on a host build KCP was not tested with or in a staff session, which no reading mends.
   */
  recheckable: boolean;
  /** Why the observer is off, or null while it is not. */
  offReason: OffReason | null;
  termMismatch: boolean;
  hasKit: boolean;
  /** The bar under the header, or null when none shows. */
  bar: HelperBar | null;
  /** Whether a subject is turned down or the page needs a look, for the launcher dot. */
  attention: boolean;
  done: number;
  total: number;
  /** Whether the card shows the line that hands the submit to the student. */
  handOff: boolean;
  /** Whether the page shows the host's confirm dialog. */
  confirmOpen: boolean;
  current: ChecklistRow | null;
  /** Whether the page shows the choose subjects step, where add for me works. */
  inStep: boolean;
  /**
   * Whether the regular registration page shows its registered summary, where Add for me
   * never runs (ADR-0081).
   */
  registered: boolean;
  observer: string;
  run: FillRun;
}

const NO_STATUSES: Readonly<Record<string, HelperStatus>> = {};

export function useHelperModel(): HelperModel {
  const route = useCompanionRoute();
  const view = useCompanionView();
  const run = useStore(fillStore, (state) => state.run);
  const turnedDownList = useStore(fillStore, (state) => state.turnedDown);
  const turnedDown = useMemo(() => new Set(turnedDownList), [turnedDownList]);
  const step = useStore(hostStore, (state) => state.page?.observation.step);
  const registered = useStore(hostStore, (state) => state.registered);
  const confirmOpen = useStore(
    hostStore,
    (state) => state.page?.observation.dialog?.kind === 'confirmSubmit',
  );
  const last = useStore(helperStore, (state) => state.last);
  const cleared = useStore(helperStore, (state) => state.clearedStop);
  const pinned = useStore(helperStore, (state) => state.current);
  const { checklist, health } = view;
  const stale = pageStale(route, health);
  const adding = run.status === 'running' ? run.subjectId : null;
  const stopped = run.status === 'stopped' && run !== cleared ? run : null;
  const stopSubject = stopped?.subjectId ?? null;
  const stopReason = stopped?.reason ?? null;
  // The registered summary is not read (ADR-0081), so like a stale page it keeps the last
  // statuses shown in this visit rather than reading every subject as still to add, which
  // would send the student to add again where each add takes effect at once. Only these
  // two read the last statuses, so a fresh reading never depends on them.
  const held = stale || registered;
  const lastShown = held ? last : NO_STATUSES;
  const { statuses, sent } = useMemo(
    () =>
      checklist === null
        ? { statuses: NO_STATUSES, sent: false }
        : deriveHelperStatuses({
            checklist,
            stale: held,
            last: lastShown,
            adding,
            stop:
              stopSubject === null || stopReason === null
                ? null
                : { subjectId: stopSubject, reason: stopReason },
            turnedDown,
          }),
    [checklist, held, lastShown, adding, stopSubject, stopReason, turnedDown],
  );

  // The page's own statuses become the last known ones the moment it cannot be read.
  useEffect(() => {
    if (!held && checklist !== null) recordLast(statuses);
  }, [held, checklist, statuses]);

  const rows = checklist?.rows ?? [];
  const order = rows.map((row) => row.subjectId);
  // A subject being added stays in focus until it settles, unless the student pressed
  // another one.
  const currentId =
    pinned !== null && order.includes(pinned)
      ? pinned
      : adding !== null && order.includes(adding)
        ? adding
        : pickCurrent(order, statuses);

  // Once the subject in focus settles on the page, the focus moves on to the next one
  // that needs action, unless a run with no subject pinned leads it. A subject the student
  // presses after it settled stays in focus.
  const before = useRef(statuses);
  useEffect(() => {
    const was = currentId === null ? undefined : before.current[currentId];
    before.current = statuses;
    const next = focusOnSettle({
      order,
      statuses,
      current: currentId,
      was,
      runLeads: adding !== null && pinned === null,
    });
    if (next !== null) setCurrent(next);
  });

  const termMismatch = checklist?.termMismatch ?? false;
  const hasKit = checklist?.hasKit ?? false;
  return {
    route,
    pick: view.pick,
    plan: view.plan,
    kit: view.kit,
    staleKit: view.staleKit,
    checklist,
    statuses,
    sent,
    stale,
    recheckable: canRecheck(health),
    offReason: health.status === 'off' ? health.reason : null,
    termMismatch,
    hasKit,
    bar: helperBar({ stale, termMismatch, hasKit }),
    attention: needsLook(statuses) || stale || termMismatch,
    // On the complete step the count is the subjects submitted over those planned.
    done: sent ? sentCount(statuses) : doneCount(statuses),
    total: rows.length,
    handOff: showsHandOff({
      onPage: route !== null,
      // The summary has no list left to check and no continue control to press.
      stale: held,
      sent,
      running: run.status === 'running',
      confirmOpen,
      statuses,
    }),
    confirmOpen,
    current: rows.find((row) => row.subjectId === currentId) ?? null,
    inStep: step === 2,
    registered,
    observer: health.status,
    run,
  };
}
