// The web app's guard against a stale tab. A tab left open across a deploy keeps
// running the old build, and the plan repository saves without reading first, so
// its next autosave would rewrite the plan root in the old shape and strip what a
// newer build added. Each tab therefore stamps its app version at boot, and before
// every plan root write the fence reads the newest stamp and the stored schema
// version and refuses the write when either is newer than this build's own. Once
// refused, the tab stays refused: the stamp only grows, and only a reload loads the
// newer build. The extension needs no fence, because an update replaces every
// content script at once.
//
// The check and the write are two steps, not one transaction. A newer tab stamps
// at boot, before its first plan write, so the only overlap is a write the old tab
// started while the newer one was booting, which the newer tab then saves over.

import { z } from 'zod';
import { CURRENT_SCHEMA_VERSION, ROOT_KEY, WEB_BUILD_KEY } from './keys';
import type { StorageAdapter } from './repo';
import { StorageFailure } from './storageFailure';

const appVersionSchema = z.string().regex(/^\d+\.\d+\.\d+$/);
const buildStampSchema = z.object({ version: appVersionSchema });
const storedVersionSchema = z.object({ schemaVersion: z.number() });

export type FenceState = 'current' | 'stale';

export interface WriteFenceOptions {
  /** The store the fence guards: IndexedDB or its memory fallback. */
  adapter: StorageAdapter;
  /** This build's app version, as major.minor.patch. */
  appVersion: string;
  /** Called once, when the fence first finds a newer build or schema. */
  onStale?: () => void;
}

export interface WriteFence {
  /** The adapter the repositories store through, with plan root writes fenced. */
  readonly adapter: StorageAdapter;
  /** Records this build as the newest unless a newer one already has. */
  stamp(): Promise<FenceState>;
}

function compareVersions(left: string, right: string): number {
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);
  for (let index = 0; index < 3; index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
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

  // Reads the newest stamp and the stored schema version, latches the fence when
  // either is newer than this build, and hands back the stamp it read.
  async function check(): Promise<string | null> {
    const stamp = await readStamp();
    const newerBuild = stamp !== null && compareVersions(stamp, ownVersion) > 0;
    if (newerBuild || (await newerSchemaStored())) markStale();
    return stamp;
  }

  // Read through a function, so the state the awaited check latched is seen.
  function isStaleNow(): boolean {
    return state === 'stale';
  }

  const fenced: StorageAdapter = {
    get: (key) => adapter.get(key),
    remove: (key) => adapter.remove(key),
    async set(key, value) {
      if (key === ROOT_KEY) {
        if (state === 'current') await check();
        if (isStaleNow()) {
          throw new StorageFailure(
            'a newer build of the app saved these plans',
          );
        }
      }
      await adapter.set(key, value);
    },
  };
  if (adapter.keys !== undefined) {
    fenced.keys = adapter.keys.bind(adapter);
  }

  return {
    adapter: fenced,
    async stamp() {
      if (state === 'current') {
        const stamp = await check();
        // A stamp that is missing, malformed, or older gives way to this build.
        if (!isStaleNow() && stamp !== ownVersion) {
          await adapter.set(WEB_BUILD_KEY, { version: ownVersion });
        }
      }
      return state;
    },
  };
}
