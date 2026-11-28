import { afterEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { putRaw, settle } from '../../../tests/support/rawIndexedDb';
import { describeStorageAdapterContract } from '../../../tests/support/storageAdapterContract';
import { DATABASE_NAME, openIndexedDbStorage } from './indexedDbAdapter';
import { StorageFailure } from './storageFailure';

let factory = new IDBFactory();

async function openFake(): Promise<
  Awaited<ReturnType<typeof openIndexedDbStorage>>
> {
  return openIndexedDbStorage(() => factory);
}

describeStorageAdapterContract('IndexedDB', {
  async open() {
    factory = new IDBFactory();
    return (await openFake()).adapter;
  },
  async reopen() {
    return (await openFake()).adapter;
  },
});

describeStorageAdapterContract('memory fallback', {
  async open() {
    return (await openIndexedDbStorage(() => undefined)).adapter;
  },
});

describe('openIndexedDbStorage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    factory = new IDBFactory();
  });

  it('reports IndexedDB available when the database opens', async () => {
    expect((await openFake()).available).toBe(true);
  });

  it('falls back to memory when there is no IndexedDB', async () => {
    const opened = await openIndexedDbStorage(() => undefined);
    expect(opened.available).toBe(false);
    await opened.adapter.set('k', { a: 1 });
    expect(await opened.adapter.get('k')).toEqual({ a: 1 });
  });

  it('falls back to memory when reading the factory throws', async () => {
    const opened = await openIndexedDbStorage(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(opened.available).toBe(false);
  });

  it('falls back to memory when open throws or its request fails', async () => {
    vi.spyOn(factory, 'open').mockImplementationOnce(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect((await openFake()).available).toBe(false);

    // A database at a higher version than this build asks for fails to open.
    const newer = await settle(() => factory.open(DATABASE_NAME, 2));
    newer.close();
    expect((await openFake()).available).toBe(false);
  });

  it('rejects a full store with a quota StorageFailure', async () => {
    const { adapter } = await openFake();
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const write = adapter.set('kcp:v1', { plans: [] });
    await expect(write).rejects.toBeInstanceOf(StorageFailure);
    await expect(write).rejects.toMatchObject({
      detail: { kind: 'storage', message: 'storage quota exceeded' },
    });
  });

  it('rejects a value with no JSON form in both stores', async () => {
    for (const opened of [
      await openFake(),
      await openIndexedDbStorage(() => undefined),
    ]) {
      await expect(opened.adapter.set('k', undefined)).rejects.toBeInstanceOf(
        StorageFailure,
      );
      await expect(opened.adapter.set('k', 1n)).rejects.toBeInstanceOf(
        StorageFailure,
      );
      expect(await opened.adapter.get('k')).toBeUndefined();
    }
  });

  it('hands up a value it did not write as JSON unchanged', async () => {
    const { adapter } = await openFake();
    await putRaw(factory, 'kcp:v1', 'not json {');
    await putRaw(factory, 'kcp:prefs', { language: 'en' });
    expect(await adapter.get('kcp:v1')).toBe('not json {');
    expect(await adapter.get('kcp:prefs')).toEqual({ language: 'en' });
  });

  it('closes for a newer build that raises the version, then fails its requests', async () => {
    const { adapter } = await openFake();
    const newer = await settle(() => factory.open(DATABASE_NAME, 2));
    await expect(adapter.get('k')).rejects.toBeInstanceOf(StorageFailure);
    newer.close();
  });
});
