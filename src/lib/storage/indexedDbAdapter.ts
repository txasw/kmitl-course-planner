// The key value adapter the web app stores through, over IndexedDB (database kcp,
// store kv), in place of the extension's browser.storage.local. Each value is kept
// as a JSON string, so a round trip drops undefined properties and turns a date into
// its ISO string, as Chrome's runtime messaging does, and a value read back is
// always a fresh copy. storage.local follows its own rules for such values (Chrome
// converts them to its own value type, Firefox keeps them through structured clone),
// but the app stores only JSON shaped data, which comes back the same through all
// three. The repositories above validate every read through Zod, as they do over
// the extension adapter, so this layer only copies.
//
// Where IndexedDB cannot open, such as a browser that blocks site storage, the app
// still runs over an in memory store with the same JSON copy rule, and the result
// says so, so the page can tell the student that plans last only until it closes.
//
// The connection is opened again when the browser drops it, as WebKit can after an
// app switch and as clearing site data does mid session, so a later save works
// without a reload. A newer build that raises the database version is the one case
// the adapter cannot work through: from then on every request is refused as a stale
// tab, and so is every request to a database this build finds already upgraded, so
// the page shows the reload notice rather than a failed save or blocked storage.

import type { StorageAdapter } from './repo';
import { StaleTabRefusal, StorageFailure } from './storageFailure';

export const DATABASE_NAME = 'kcp';
export const STORE_NAME = 'kv';
export const DATABASE_VERSION = 1;

export interface OpenedStorage {
  readonly adapter: StorageAdapter;
  /** False when IndexedDB could not open and values live in memory only. */
  readonly available: boolean;
}

// The lib types say stringify always gives a string, but it gives undefined for a
// top level undefined, function, or symbol, so the wider type keeps that check.
function stringify(value: unknown): string | undefined {
  return JSON.stringify(value);
}

function toJson(value: unknown): string | StorageFailure {
  try {
    return stringify(value) ?? new StorageFailure('the value has no JSON form');
  } catch {
    return new StorageFailure('the value has no JSON form');
  }
}

// A string this adapter did not write as JSON is handed up unchanged, so the
// repository above quarantines it rather than this layer reading it as absent.
function fromJson(stored: unknown): unknown {
  if (typeof stored !== 'string') return stored;
  try {
    const parsed: unknown = JSON.parse(stored);
    return parsed;
  } catch {
    return stored;
  }
}

function errorName(cause: unknown): string {
  return typeof cause === 'object' &&
    cause !== null &&
    'name' in cause &&
    typeof cause.name === 'string'
    ? cause.name
    : 'UnknownError';
}

function failure(cause: unknown): StorageFailure {
  const name = errorName(cause);
  return new StorageFailure(
    name === 'QuotaExceededError'
      ? 'storage quota exceeded'
      : `indexeddb request failed: ${name}`,
  );
}

function supersededRefusal(): StaleTabRefusal {
  return new StaleTabRefusal('a newer build of the app upgraded the database');
}

// Settles when the transaction completes rather than when the request succeeds,
// because a write can still fail at commit, which is where a quota error surfaces.
function settle<T>(
  transaction: IDBTransaction,
  start: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    let request: IDBRequest<T>;
    try {
      request = start(transaction.objectStore(STORE_NAME));
    } catch (error) {
      reject(failure(error));
      return;
    }
    transaction.oncomplete = () => {
      resolve(request.result);
    };
    transaction.onabort = () => {
      reject(failure(transaction.error ?? request.error));
    };
  });
}

// Rejects with the browser's own error, so the caller can tell a database a newer
// build upgraded (VersionError) from one that cannot open at all.
function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new DOMException('open failed', 'UnknownError'));
    };
  });
}

/**
 * The adapter over the web app's database. It starts from the connection the boot
 * opened, or from none when the boot found the database upgraded by a newer build.
 */
function createIndexedDbAdapter(
  factory: IDBFactory,
  first: IDBDatabase | undefined,
): StorageAdapter {
  let superseded = first === undefined;
  let open: IDBDatabase | null = null;
  let opening: Promise<IDBDatabase> | null = null;

  function drop(db: IDBDatabase): void {
    if (open === db) open = null;
  }

  function watch(db: IDBDatabase): IDBDatabase {
    // A later build that raises the version waits on open connections, so this
    // one steps aside for good.
    db.onversionchange = () => {
      superseded = true;
      db.close();
    };
    // Fires only when the browser closes the connection, not on close() above.
    db.onclose = () => {
      drop(db);
    };
    open = db;
    return db;
  }

  if (first !== undefined) watch(first);

  function connect(): Promise<IDBDatabase> {
    if (superseded) return Promise.reject(supersededRefusal());
    if (open !== null) return Promise.resolve(open);
    opening ??= openDatabase(factory).then(
      (db) => {
        opening = null;
        return watch(db);
      },
      (error: unknown) => {
        opening = null;
        if (errorName(error) !== 'VersionError') throw failure(error);
        superseded = true;
        throw supersededRefusal();
      },
    );
    return opening;
  }

  // A connection the browser has closed throws when asked for a transaction, even
  // where its close event never fired, so a throw drops it and one reopen follows.
  async function begin(mode: IDBTransactionMode): Promise<IDBTransaction> {
    const db = await connect();
    try {
      return db.transaction(STORE_NAME, mode);
    } catch {
      drop(db);
    }
    const again = await connect();
    try {
      return again.transaction(STORE_NAME, mode);
    } catch (error) {
      drop(again);
      throw failure(error);
    }
  }

  async function run<T>(
    mode: IDBTransactionMode,
    start: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    return settle(await begin(mode), start);
  }

  return {
    async get(key) {
      return fromJson(
        await run<unknown>('readonly', (store) => store.get(key)),
      );
    },
    async set(key, value) {
      const text = toJson(value);
      if (text instanceof StorageFailure) throw text;
      await run('readwrite', (store) => store.put(text, key));
    },
    async remove(key) {
      await run('readwrite', (store) => store.delete(key));
    },
    async keys() {
      const keys = await run('readonly', (store) => store.getAllKeys());
      return keys.filter((key): key is string => typeof key === 'string');
    },
  };
}

function createMemoryAdapter(): StorageAdapter {
  const values = new Map<string, string>();
  return {
    get(key) {
      return Promise.resolve(fromJson(values.get(key)));
    },
    set(key, value) {
      const text = toJson(value);
      if (text instanceof StorageFailure) return Promise.reject(text);
      values.set(key, text);
      return Promise.resolve();
    },
    remove(key) {
      values.delete(key);
      return Promise.resolve();
    },
    keys() {
      return Promise.resolve([...values.keys()]);
    },
  };
}

/**
 * Opens the web app's store. Reading the factory can itself throw where site
 * storage is blocked, so it is read inside the guard. A database a newer build
 * upgraded gives an adapter that refuses every request as a stale tab; any other
 * failure to open gives the memory store with available false instead of failing
 * the boot.
 */
export async function openIndexedDbStorage(
  getFactory: () => IDBFactory | undefined = () => globalThis.indexedDB,
): Promise<OpenedStorage> {
  try {
    const factory = getFactory();
    if (factory !== undefined) {
      const db = await openDatabase(factory).catch((error: unknown) => {
        if (errorName(error) === 'VersionError') return undefined;
        throw error;
      });
      return { adapter: createIndexedDbAdapter(factory, db), available: true };
    }
  } catch {
    // Fall through to the memory store, which the flag reports.
  }
  return { adapter: createMemoryAdapter(), available: false };
}
