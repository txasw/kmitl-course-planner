import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { makePlan } from '../../../tests/support/domain-builders';
import { createMemoryStorage } from '../../../tests/support/memoryStorage';
import { openIndexedDbStorage } from './indexedDbAdapter';
import { PREFS_KEY, ROOT_KEY, WEB_BUILD_KEY } from './keys';
import { createPlanRepository, emptyRoot, type StorageAdapter } from './repo';
import { StorageFailure } from './storageFailure';
import { createWriteFence } from './writeFence';

const root = { ...emptyRoot(), plans: [makePlan()] };

let store: StorageAdapter;

beforeEach(async () => {
  const factory = new IDBFactory();
  store = (await openIndexedDbStorage(() => factory)).adapter;
});

describe('createWriteFence stamp', () => {
  it('records this build when no tab has', async () => {
    const fence = createWriteFence({ adapter: store, appVersion: '1.7.2' });
    expect(await fence.stamp()).toBe('current');
    expect(await store.get(WEB_BUILD_KEY)).toEqual({ version: '1.7.2' });
  });

  it('replaces an older or malformed stamp and leaves its own alone', async () => {
    for (const stamp of [{ version: '1.7.1' }, { version: 'x' }, 'garbage']) {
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

  it('turns stale at boot under a newer stamp and keeps that stamp', async () => {
    await store.set(WEB_BUILD_KEY, { version: '1.10.0' });
    const onStale = vi.fn();
    const fence = createWriteFence({
      adapter: store,
      appVersion: '1.9.9',
      onStale,
    });
    expect(await fence.stamp()).toBe('stale');
    expect(onStale).toHaveBeenCalledOnce();
    expect(await store.get(WEB_BUILD_KEY)).toEqual({ version: '1.10.0' });
  });

  it('turns stale at boot over a newer stored schema', async () => {
    await store.set(ROOT_KEY, { schemaVersion: 2, plans: [] });
    const fence = createWriteFence({ adapter: store, appVersion: '1.7.2' });
    expect(await fence.stamp()).toBe('stale');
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

  it('refuses an old build saving after a newer build stamped', async () => {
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
    await expect(repo.save(changed)).rejects.toBeInstanceOf(StorageFailure);
    await expect(repo.save(changed)).rejects.toMatchObject({
      detail: { kind: 'storage' },
    });
    expect(await store.get(ROOT_KEY)).toEqual(root);
    expect(onStale).toHaveBeenCalledOnce();
  });

  it('refuses a write over a newer stored schema version', async () => {
    const newer = { schemaVersion: 2, plans: [], added: true };
    const fence = createWriteFence({ adapter: store, appVersion: '1.7.2' });
    await fence.stamp();
    await store.set(ROOT_KEY, newer);
    await expect(fence.adapter.set(ROOT_KEY, root)).rejects.toBeInstanceOf(
      StorageFailure,
    );
    expect(await store.get(ROOT_KEY)).toEqual(newer);
  });

  it('passes other keys through even when stale', async () => {
    await store.set(WEB_BUILD_KEY, { version: '2.0.0' });
    const fence = createWriteFence({ adapter: store, appVersion: '1.7.2' });
    expect(await fence.stamp()).toBe('stale');
    await fence.adapter.set(PREFS_KEY, { language: 'en' });
    expect(await fence.adapter.get(PREFS_KEY)).toEqual({ language: 'en' });
    expect([...((await fence.adapter.keys?.()) ?? [])].sort()).toEqual([
      PREFS_KEY,
      WEB_BUILD_KEY,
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
