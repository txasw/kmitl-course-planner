import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  IDBDatabase as FakeDatabase,
  IDBFactory,
  IDBObjectStore,
  forceCloseDatabase,
} from 'fake-indexeddb';
import { putRaw, settle } from '../../../tests/support/rawIndexedDb';
import { describeStorageAdapterContract } from '../../../tests/support/storageAdapterContract';
import {
  DATABASE_NAME,
  DATABASE_VERSION,
  openIndexedDbStorage,
} from './indexedDbAdapter';
import { StaleTabRefusal, StorageFailure } from './storageFailure';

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

// The web stores copy through JSON, which the shared contract leaves to each store,
// so these pin it for the IndexedDB store and its memory fallback alone.
describe('the web stores copy values through JSON', () => {
  const stores = [
    ['IndexedDB', () => openIndexedDbStorage(() => new IDBFactory())],
    ['memory fallback', () => openIndexedDbStorage(() => undefined)],
  ] as const;

  for (const [name, open] of stores) {
    it(`drops an undefined property and stores a date as its ISO string in ${name}`, async () => {
      const { adapter } = await open();
      const at = new Date('2026-11-28T04:30:00.000Z');
      await adapter.set('k', { kept: 1, dropped: undefined, at });
      expect(await adapter.get('k')).toStrictEqual({
        kept: 1,
        at: '2026-11-28T04:30:00.000Z',
      });
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  factory = new IDBFactory();
});

// Records each connection the adapter opens, so a test can drop one as the
// browser would.
function recordConnections(): IDBDatabase[] {
  const connections: IDBDatabase[] = [];
  const open = factory.open.bind(factory);
  vi.spyOn(factory, 'open').mockImplementation((name, version) => {
    const request = open(name, version);
    request.addEventListener('success', () => {
      connections.push(request.result);
    });
    return request;
  });
  return connections;
}

function onlyConnection(connections: IDBDatabase[]): IDBDatabase {
  const [first] = connections;
  if (first === undefined) throw new Error('no connection opened');
  return first;
}

// Closes a connection as the browser does when it drops one, firing its close
// event. The fake types the parameter as its database class rather than an
// instance of it, so the connection is passed through that declared type.
function dropConnection(db: IDBDatabase): void {
  forceCloseDatabase(db as unknown as typeof FakeDatabase);
}

describe('openIndexedDbStorage', () => {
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

  it('falls back to memory when open throws', async () => {
    vi.spyOn(factory, 'open').mockImplementationOnce(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect((await openFake()).available).toBe(false);
  });

  it('refuses every request as stale over a database a newer build upgraded', async () => {
    const newer = await settle(() =>
      factory.open(DATABASE_NAME, DATABASE_VERSION + 1),
    );
    newer.close();
    const opened = await openFake();
    expect(opened.available).toBe(true);
    await expect(opened.adapter.get('k')).rejects.toBeInstanceOf(
      StaleTabRefusal,
    );
    await expect(opened.adapter.set('k', 1)).rejects.toBeInstanceOf(
      StaleTabRefusal,
    );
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
});

describe('IndexedDB write failures', () => {
  it('rejects a write the store refuses at once with a quota StorageFailure', async () => {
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

  it('rejects a write whose transaction aborts at commit, as a full store does', async () => {
    const { adapter } = await openFake();
    await adapter.set('kcp:v1', { plans: ['kept'] });
    const quota = new DOMException('full', 'QuotaExceededError');
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      value: unknown,
      key?: IDBValidKey,
    ) {
      // The spy stands in for put, so the write is queued through add and the
      // transaction aborts before it runs.
      const request = this.add(value, key);
      const { transaction } = this;
      transaction.abort();
      // The browser sets the commit error on the transaction; the fake cannot
      // run out of space, so the abort carries the error a full disk gives.
      Object.defineProperty(transaction, 'error', {
        configurable: true,
        get: () => quota,
        set: () => undefined,
      });
      return request;
    });
    await expect(adapter.set('kcp:v1', { plans: [] })).rejects.toMatchObject({
      detail: { kind: 'storage', message: 'storage quota exceeded' },
    });
    vi.restoreAllMocks();
    expect(await adapter.get('kcp:v1')).toEqual({ plans: ['kept'] });
  });

  it('names an abort with no transaction error by its request error', async () => {
    const { adapter } = await openFake();
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      value: unknown,
      key?: IDBValidKey,
    ) {
      // The spy stands in for put, so the write is queued through add and the
      // transaction aborts before it runs.
      const request = this.add(value, key);
      this.transaction.abort();
      return request;
    });
    await expect(adapter.set('k', 1)).rejects.toMatchObject({
      detail: { message: 'indexeddb request failed: AbortError' },
    });
  });
});

describe('IndexedDB connection', () => {
  it('opens again after the browser closes the connection', async () => {
    const connections = recordConnections();
    const { adapter } = await openFake();
    await adapter.set('k', { a: 1 });
    dropConnection(onlyConnection(connections));
    expect(await adapter.get('k')).toEqual({ a: 1 });
    await adapter.set('k', { a: 2 });
    expect(connections).toHaveLength(2);
    expect(await adapter.get('k')).toEqual({ a: 2 });
  });

  it('opens again when a lost connection throws without a close event', async () => {
    const { adapter } = await openFake();
    await adapter.set('k', 1);
    vi.spyOn(FakeDatabase.prototype, 'transaction').mockImplementationOnce(
      () => {
        throw new DOMException('lost', 'UnknownError');
      },
    );
    expect(await adapter.get('k')).toBe(1);
  });

  it('fails the request when the reopened connection throws too', async () => {
    const { adapter } = await openFake();
    vi.spyOn(FakeDatabase.prototype, 'transaction').mockImplementation(() => {
      throw new DOMException('lost', 'InvalidStateError');
    });
    const read = adapter.get('k');
    await expect(read).rejects.toBeInstanceOf(StorageFailure);
    await expect(read).rejects.not.toBeInstanceOf(StaleTabRefusal);
    vi.restoreAllMocks();
    expect(await adapter.get('k')).toBeUndefined();
  });

  it('fails the request when the reopen fails, and opens on a later one', async () => {
    const connections = recordConnections();
    const { adapter } = await openFake();
    dropConnection(onlyConnection(connections));
    vi.spyOn(factory, 'open').mockImplementationOnce(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    await expect(adapter.get('k')).rejects.toBeInstanceOf(StorageFailure);
    expect(await adapter.get('k')).toBeUndefined();
  });

  it('steps aside for a newer build that raises the version, then refuses as stale', async () => {
    const { adapter } = await openFake();
    const newer = await settle(() =>
      factory.open(DATABASE_NAME, DATABASE_VERSION + 1),
    );
    await expect(adapter.get('k')).rejects.toBeInstanceOf(StaleTabRefusal);
    await expect(adapter.set('k', 1)).rejects.toBeInstanceOf(StaleTabRefusal);
    newer.close();
  });

  it('refuses as stale when a newer build upgraded while the connection was down', async () => {
    const connections = recordConnections();
    const { adapter } = await openFake();
    dropConnection(onlyConnection(connections));
    const newer = await settle(() =>
      factory.open(DATABASE_NAME, DATABASE_VERSION + 1),
    );
    newer.close();
    await expect(adapter.get('k')).rejects.toBeInstanceOf(StaleTabRefusal);
  });
});
