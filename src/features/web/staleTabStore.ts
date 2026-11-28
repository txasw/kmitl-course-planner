// Whether this web tab is stale: since this tab loaded, another build of the app has
// stamped the write fence, written a newer schema, or upgraded the database, so the fence
// refuses every plan write until the page reloads (ADR-0080). The entry gives the fence a
// stale callback through the boot latch below, and the reload notice reads it. It never
// clears, since only a reload ends a stale tab.

import { createStore } from 'zustand/vanilla';

interface StaleTabState {
  stale: boolean;
  markStale: () => void;
}

export const staleTabStore = createStore<StaleTabState>((set) => ({
  stale: false,
  markStale: () => {
    set({ stale: true });
  },
}));

export interface StaleLatch {
  /** The write fence's stale callback. */
  onStale: () => void;
  /** Ends the boot stamp, so a fence that turns stale from now on marks the tab. */
  finishBoot: () => void;
}

// A fence that turns stale during the boot stamp met plans that a newer build saved,
// while this page is the build the site serves, as after a rollback past a schema or
// database upgrade. A reload would load this same build, so the reload notice would
// ask for it every time; the plan load refuses those plans instead and its card says
// why. Only a fence that turns stale after the boot marks the tab.
/** The fence's stale callback, which marks the tab only once the boot stamp is done. */
export function createStaleLatch(markStale: () => void): StaleLatch {
  let booted = false;
  return {
    onStale: () => {
      if (booted) markStale();
    },
    finishBoot: () => {
      booted = true;
    },
  };
}
