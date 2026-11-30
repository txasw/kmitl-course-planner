// The read only observer's lifecycle on the pre registration page (ADR-0077) and the
// regular registration page (ADR-0081), each read as itself, so a move between the two
// leaves one page and arrives on the other. It reads the page once on arrival and again
// 150 ms after the watched roots settle, through one MutationObserver scoped to the
// registration panel, the dialogs, and the toasts, at most once a second while the page
// shows no panel (watchPage.ts), and stops for the page once the health machine turns it
// off. The student's Check again starts the reading over, and the health machine keeps
// it off once it is off. It sends
// no request, stores nothing, and acts on nothing: a reading only updates the memory
// store. The helper names no plan until the page term is read. After TERM_WAIT_MS on an
// arrival, a page whose panel shows with no term in its header gets the fallback
// checklist; a page that shows no panel at all, as a slow page does, keeps the helper
// waiting, up to EMPTY_PAGE_WAIT_MS, so a page that is still loading never shows a plan of
// another term.

import { useEffect } from 'react';
import { useStore } from 'zustand';
import { buildTrust } from '@/lib/regis/hostBuild';
import { useCompanionRoute, useHelperPlanPick } from '../useCompanion';
import { buildCheckStore } from './buildCheckStore';
import { readHostPage, readScriptNames, type PageReading } from './hostDom';
import { hostStore } from './hostStore';
import { isSurrogateSession } from './surrogate';
import { watchHostPage } from './watchPage';

/** How long the helper waits for the page term before a panel with no term falls back. */
export const TERM_WAIT_MS = 15_000;

/** The longest the helper waits for the page term on a page that never shows its panel. */
export const EMPTY_PAGE_WAIT_MS = 60_000;

function plannedKeyOf(subjectIds: readonly string[]): string {
  return [...new Set(subjectIds)].sort().join(' ');
}

export function useHostObserver(): void {
  const route = useCompanionRoute();
  const checks = useStore(hostStore, (state) => state.checks);
  // The build's trust changes once, when the host check answers, and the reading starts
  // over with it.
  const build = useStore(buildCheckStore, (state) =>
    buildTrust(readScriptNames(document), state.check, route),
  );
  // The planned ids are those of the plan the helper shows, which follows the page term.
  const pick = useHelperPlanPick();
  const plannedKey = plannedKeyOf(
    pick.kind === 'plan'
      ? pick.plan.entries.map((entry) => entry.subjectId)
      : [],
  );
  // The page and its term are forgotten only on leaving it; reading it again for another
  // planned set or a Check again starts over and keeps the term the header showed.
  useEffect(() => {
    if (route === null) return undefined;
    const due = window.setTimeout(() => {
      hostStore.getState().dueTermWait();
    }, TERM_WAIT_MS);
    const ceiling = window.setTimeout(() => {
      hostStore.getState().endTermWait();
    }, EMPTY_PAGE_WAIT_MS);
    return () => {
      window.clearTimeout(due);
      window.clearTimeout(ceiling);
      hostStore.getState().leave();
    };
  }, [route]);
  useEffect(() => {
    if (route === null) return;
    const planned = new Set(plannedKey.split(' ').filter((id) => id !== ''));
    const end = watchHostPage(document, () => {
      const gate = { surrogate: isSurrogateSession(), build };
      const open = !gate.surrogate && gate.build === 'tested';
      const reading: PageReading = open
        ? readHostPage(document, planned, route)
        : { reading: 'absent' };
      hostStore.getState().record(gate, reading);
      return hostStore.getState().health.status === 'off'
        ? 'off'
        : reading.reading;
    });
    return () => {
      end();
      hostStore.getState().restart();
    };
  }, [route, plannedKey, checks, build]);
}
