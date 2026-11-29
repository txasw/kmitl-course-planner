import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { makePlan } from '../../../tests/support/domain-builders';
import { createMemoryStorage } from '../../../tests/support/memoryStorage';
import { settle } from '../../../tests/support/rawIndexedDb';
import {
  DATABASE_NAME,
  DATABASE_VERSION,
  openIndexedDbStorage,
} from './indexedDbAdapter';
import { PREFS_KEY, ROOT_KEY, WEB_BUILD_KEY } from './keys';
import { createPlanRepository, emptyRoot, type StorageAdapter } from './repo';
import { StaleTabRefusal } from './storageFailure';
import { createWriteFence } from './writeFence';

const root = { ...emptyRoot(), plans: [makePlan()] };

let factory: IDBFactory;
let store: StorageAdapter;

beforeEach(async () => {
  factory = new IDBFactory();
  store = (await openIndexedDbStorage(() => factory)).adapter;
});

describe('createWriteFence stamp', () => {
  it('records this build when no tab has', async () => {
    const fence = createWriteFence({ adapter: store, appVersion: '1.7.2' });
    expect(await fence.stamp()).toBe('current');
    expect(await store.get(WEB_BUILD_KEY)).toEqual({ version: '1.7.2' });
  });

  it('takes over an older, newer, or malformed stamp and leaves its own alone', async () => {
    const stamps = [{ version: '1.7.1' }, { version: '1.8.0' }, 'garbage'];
    for (const stamp of stamps) {
      await store.set(WEB_BUILD_KEY, stamp);
      const fence = createWriteFence({ adapter: store, appVersion: '1.7.2' });
      expect(await fence.stamp()).toBe('current');
      expect(await store.get(WEB_BUILD_KEY)).toEqual({ version: '1.7.2' });
    }
    const memory = createMemoryStorage({
      [WEB_BUILD_KEY]: { version: '1.7.2' },
    });
    await createWriteFence({ adapter: memory, appVersion: '1.7.2' }).stamp();
    expect(memory.set).not.toHaveBeenCalled();
  });

  it('turns stale at boot over a newer stored schema and keeps the stamp', async () => {
    await store.set(WEB_BUILD_KEY, { version: '1.9.0' });
    await store.set(ROOT_KEY, { schemaVersion: 2, plans: [] });
    const onStale = vi.fn();
    const fence = createWriteFence({
      adapter: store,
      appVersion: '1.7.2',
      onStale,
    });
    expect(await fence.stamp()).toBe('stale');
    expect(onStale).toHaveBeenCalledOnce();
    expect(await store.get(WEB_BUILD_KEY)).toEqual({ version: '1.9.0' });
  });

  it('refuses a malformed own version', () => {
    expect(() =>
      createWriteFence({ adapter: store, appVersion: 'dev' }),
    ).toThrow();
  });
});

describe('createWriteFence plan root writes', () => {
  it('lets the same build write', async () => {
    const fence = createWriteFence({ adapter: store, appVersion: '1.7.2' });
    await fence.stamp();
    expect((await createPlanRepository(fence.adapter).save(root)).ok).toBe(
      true,
    );
    expect(await store.get(ROOT_KEY)).toEqual(root);
  });

  it('refuses an old build saving after a newer build booted', async () => {
    await store.set(ROOT_KEY, root);
    const onStale = vi.fn();
    const old = createWriteFence({
      adapter: store,
      appVersion: '1.7.2',
      onStale,
    });
    expect(await old.stamp()).toBe('current');
    await createWriteFence({ adapter: store, appVersion: '1.8.0' }).stamp();

    const repo = createPlanRepository(old.adapter);
    const changed = { ...root, plans: [] };
    await expect(repo.save(changed)).rejects.toBeInstanceOf(StaleTabRefusal);
    await expect(repo.save(changed)).rejects.toMatchObject({
      detail: { kind: 'storage' },
    });
    expect(await store.get(ROOT_KEY)).toEqual(root);
    expect(onStale).toHaveBeenCalledOnce();
  });

  it('lets a rolled back build save and fences the withdrawn one', async () => {
    const withdrawn = createWriteFence({
      adapter: store,
      appVersion: '1.8.0',
    });
    await withdrawn.stamp();
    await withdrawn.adapter.set(ROOT_KEY, root);

    const rolledBack = createWriteFence({
      adapter: store,
      appVersion: '1.7.2',
    });
    expect(await rolledBack.stamp()).toBe('current');
    const changed = { ...root, plans: [] };
    await rolledBack.adapter.set(ROOT_KEY, changed);
    expect(await store.get(ROOT_KEY)).toEqual(changed);

    await expect(withdrawn.adapter.set(ROOT_KEY, root)).rejects.toBeInstanceOf(
      StaleTabRefusal,
    );
    expect(await store.get(ROOT_KEY)).toEqual(changed);
  });

  it('fences whichever of two booting builds stamped first', async () => {
    const first = createWriteFence({ adapter: store, appVersion: '1.8.0' });
    const second = createWriteFence({ adapter: store, appVersion: '1.7.2' });
    await Promise.all([first.stamp(), second.stamp()]);
    const owner = await store.get(WEB_BUILD_KEY);
    const [winner, loser] =
      JSON.stringify(owner) === JSON.stringify({ version: '1.8.0' })
        ? [first, second]
        : [second, first];
    await winner.adapter.set(ROOT_KEY, root);
    await expect(loser.adapter.set(ROOT_KEY, root)).rejects.toBeInstanceOf(
      StaleTabRefusal,
    );
  });

  it('refuses a write over a newer stored schema version', async () => {
    const newer = { schemaVersion: 2, plans: [], added: true };
    const fence = createWriteFence({ adapter: store, appVersion: '1.7.2' });
    await fence.stamp();
    await store.set(ROOT_KEY, newer);
    await expect(fence.adapter.set(ROOT_KEY, root)).rejects.toBeInstanceOf(
      StaleTabRefusal,
    );
    expect(await store.get(ROOT_KEY)).toEqual(newer);
  });

  it('lets a write through when the stamp has gone', async () => {
    const fence = createWriteFence({ adapter: store, appVersion: '1.7.2' });
    await fence.stamp();
    await store.remove(WEB_BUILD_KEY);
    await fence.adapter.set(ROOT_KEY, root);
    expect(await store.get(ROOT_KEY)).toEqual(root);
  });

  it('passes other keys through even when stale', async () => {
    await store.set(ROOT_KEY, { schemaVersion: 2, plans: [] });
    const fence = createWriteFence({ adapter: store, appVersion: '1.7.2' });
    expect(await fence.stamp()).toBe('stale');
    await fence.adapter.set(PREFS_KEY, { language: 'en' });
    expect(await fence.adapter.get(PREFS_KEY)).toEqual({ language: 'en' });
    expect([...((await fence.adapter.keys?.()) ?? [])].sort()).toEqual([
      PREFS_KEY,
      ROOT_KEY,
    ]);
    await fence.adapter.remove(PREFS_KEY);
    expect(await store.get(PREFS_KEY)).toBeUndefined();
  });

  it('lists no keys for a store that cannot list them', () => {
    const memory = createMemoryStorage();
    const fence = createWriteFence({ adapter: memory, appVersion: '1.7.2' });
    expect('keys' in fence.adapter).toBe(false);
  });
});

describe('createWriteFence over a database a newer build upgraded', () => {
  it('turns stale at boot when the database is already upgraded', async () => {
    const newer = await settle(() =>
      factory.open(DATABASE_NAME, DATABASE_VERSION + 1),
    );
    newer.close();
    const upgraded = (await openIndexedDbStorage(() => factory)).adapter;
    const onStale = vi.fn();
    const fence = createWriteFence({
      adapter: upgraded,
      appVersion: '1.7.2',
      onStale,
    });
    expect(await fence.stamp()).toBe('stale');
    expect(onStale).toHaveBeenCalledOnce();
  });

  it('turns stale on the first request after an upgrade mid session', async () => {
    const onStale = vi.fn();
    const fence = createWriteFence({
      adapter: store,
      appVersion: '1.7.2',
      onStale,
    });
    expect(await fence.stamp()).toBe('current');
    const newer = await settle(() =>
      factory.open(DATABASE_NAME, DATABASE_VERSION + 1),
    );
    await expect(fence.adapter.get(PREFS_KEY)).rejects.toBeInstanceOf(
      StaleTabRefusal,
    );
    expect(onStale).toHaveBeenCalledOnce();
    await expect(fence.adapter.set(ROOT_KEY, root)).rejects.toBeInstanceOf(
      StaleTabRefusal,
    );
    expect(await fence.stamp()).toBe('stale');
    newer.close();
  });

  it('passes on a storage failure that is not a stale refusal', async () => {
    const failing: StorageAdapter = {
      ...createMemoryStorage(),
      get: () => Promise.reject(new Error('disk')),
    };
    const fence = createWriteFence({ adapter: failing, appVersion: '1.7.2' });
    await expect(fence.stamp()).rejects.toThrow('disk');
    await expect(fence.adapter.get(PREFS_KEY)).rejects.toThrow('disk');
  });
});
