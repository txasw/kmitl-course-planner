// The web app's guard against a stale tab. A tab left open across a deploy keeps
// running the old build, and the plan repository saves without reading first, so
// its next autosave would rewrite the plan root in the old shape and strip what a
// newer build added. Each tab therefore stamps its app version at boot, and before
// every plan root write the fence reads the stamp and the stored schema version
// and refuses the write when another build has stamped since or the stored schema
// is newer than this build's own. Once refused, the tab stays refused until a
// reload loads the build the site now serves.
//
// A boot takes the stamp over whatever version it holds, newer or older. A page
// that has just loaded is the build the site serves at that moment, so the stamp
// names the deployed build rather than the highest one ever seen. That is what lets
// a rollback recover: the rolled back build stamps its own version, saves as usual,
// and fences any tab still running the withdrawn release. The one exception is a
// stored schema newer than this build reads, where the boot leaves the stamp alone,
// so an old copy cannot fence the tabs that wrote that schema.
//
// Two tabs booting at the same moment race only for the stamp, and whichever lands
// last owns it; the other meets the fence at its next plan root write and reloads.
// The fence's check and its write are two steps, not one transaction, so a write
// an old tab had already checked can still land just after a newer tab stamps. It
// holds only what the old build knew. The newer tab stamps before its first plan
// root write, so that write strips nothing the newer build had stored; until the
// newer tab next saves, the stored root keeps the older shape.
//
// The extension needs no fence, because an update replaces every content script at
// once.

import { z } from 'zod';
import { CURRENT_SCHEMA_VERSION, ROOT_KEY, WEB_BUILD_KEY } from './keys';
import type { StorageAdapter } from './repo';
import { StaleTabRefusal } from './storageFailure';

const appVersionSchema = z.string().regex(/^\d+\.\d+\.\d+$/);
const buildStampSchema = z.object({ version: appVersionSchema });
const storedVersionSchema = z.object({ schemaVersion: z.number() });

export type FenceState = 'current' | 'stale';

export interface WriteFenceOptions {
  /** The store the fence guards: IndexedDB or its memory fallback. */
  adapter: StorageAdapter;
  /** This build's app version, as major.minor.patch. */
  appVersion: string;
  /** Called once, when the fence first finds another build or a newer schema. */
  onStale?: () => void;
}

export interface WriteFence {
  /** The adapter the repositories store through, with plan root writes fenced. */
  readonly adapter: StorageAdapter;
  /** Records this build as the one the site serves, unless the schema is newer. */
  stamp(): Promise<FenceState>;
}

export function createWriteFence(options: WriteFenceOptions): WriteFence {
  const { adapter, onStale } = options;
  // A malformed own version is a build fault, so it fails at boot rather than
  // letting the fence compare against nothing.
  const ownVersion = appVersionSchema.parse(options.appVersion);
  let state: FenceState = 'current';

  function markStale(): void {
    if (state === 'stale') return;
    state = 'stale';
    onStale?.();
  }

  async function readStamp(): Promise<string | null> {
    const stamp = buildStampSchema.safeParse(await adapter.get(WEB_BUILD_KEY));
    return stamp.success ? stamp.data.version : null;
  }

  async function newerSchemaStored(): Promise<boolean> {
    const root = storedVersionSchema.safeParse(await adapter.get(ROOT_KEY));
    return root.success && root.data.schemaVersion > CURRENT_SCHEMA_VERSION;
  }

  // Read through a function, so the state an awaited check latched is seen.
  function isStaleNow(): boolean {
    return state === 'stale';
  }

  // A missing or malformed stamp names no other build, so it fences nothing.
  async function checkBeforeRootWrite(): Promise<void> {
    const stamp = await readStamp();
    const otherBuild = stamp !== null && stamp !== ownVersion;
    if (otherBuild || (await newerSchemaStored())) markStale();
  }

  // A store that refuses as a stale tab, such as a database a newer build
  // upgraded, latches the fence as well, so the tab shows its reload notice.
  async function observe<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof StaleTabRefusal) markStale();
      throw error;
    }
  }

  const fenced: StorageAdapter = {
    get: (key) => observe(() => adapter.get(key)),
    remove: (key) => observe(() => adapter.remove(key)),
    set: (key, value) =>
      observe(async () => {
        if (key === ROOT_KEY) {
          if (state === 'current') await checkBeforeRootWrite();
          if (isStaleNow()) {
            throw new StaleTabRefusal(
              'another build of the app owns these plans',
            );
          }
        }
        await adapter.set(key, value);
      }),
  };
  if (adapter.keys !== undefined) {
    const keys = adapter.keys.bind(adapter);
    fenced.keys = () => observe(keys);
  }

  async function stampOnce(): Promise<void> {
    if (await newerSchemaStored()) {
      markStale();
    } else if ((await readStamp()) !== ownVersion) {
      await adapter.set(WEB_BUILD_KEY, { version: ownVersion });
    }
  }

  return {
    adapter: fenced,
    async stamp() {
      if (state === 'current') {
        try {
          await observe(stampOnce);
        } catch (error) {
          if (!(error instanceof StaleTabRefusal)) throw error;
        }
      }
      return state;
    },
  };
}
