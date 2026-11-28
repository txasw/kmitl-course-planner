// Whether this web tab is stale: another build of the app has stamped the write fence
// since this tab loaded, or the stored plans carry a newer schema, so the fence refuses
// every plan write until the page reloads (ADR-0080). The entry gives the fence a stale
// callback that sets it, and the reload notice reads it. It never clears, since only a
// reload ends a stale tab.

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
