// The key value adapter the web app stores through, over IndexedDB (database kcp,
// store kv), in place of the extension's browser.storage.local. Each value is kept
// as a JSON string, so a round trip drops undefined properties and turns dates into
// strings exactly as storage.local and runtime messaging do in Chrome, and a value
// read back is always a fresh copy. The repositories above validate every read
// through Zod, as they do over the extension adapter, so this layer only copies.
//
// Where IndexedDB cannot open, such as a browser that blocks site storage, the app
// still runs over an in memory store with the same JSON copy rule, and the result
// says so, so the page can tell the student that plans last only until it closes.

import type { StorageAdapter } from './repo';
import { StorageFailure } from './storageFailure';

export const DATABASE_NAME = 'kcp';
export const STORE_NAME = 'kv';
const DATABASE_VERSION = 1;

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

function failure(cause: unknown): StorageFailure {
  const name =
    typeof cause === 'object' &&
    cause !== null &&
    'name' in cause &&
    typeof cause.name === 'string'
      ? cause.name
      : 'UnknownError';
  return new StorageFailure(
    name === 'QuotaExceededError'
      ? 'storage quota exceeded'
      : `indexeddb request failed: ${name}`,
  );
}

// Settles when the transaction completes rather than when the request succeeds,
// because a write can still fail at commit, which is where a quota error surfaces.
function run<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  start: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    let transaction: IDBTransaction;
    let request: IDBRequest<T>;
    try {
      transaction = db.transaction(STORE_NAME, mode);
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
      const db = request.result;
      // A later build that raises the version waits on open connections, so this
      // one steps aside; its later requests then fail as storage failures.
      db.onversionchange = () => {
        db.close();
      };
      resolve(db);
    };
    request.onerror = () => {
      reject(failure(request.error));
    };
  });
}

function createIndexedDbAdapter(db: IDBDatabase): StorageAdapter {
  return {
    async get(key) {
      const stored = await run<unknown>(db, 'readonly', (store) =>
        store.get(key),
      );
      return fromJson(stored);
    },
    async set(key, value) {
      const text = toJson(value);
      if (text instanceof StorageFailure) throw text;
      await run(db, 'readwrite', (store) => store.put(text, key));
    },
    async remove(key) {
      await run(db, 'readwrite', (store) => store.delete(key));
    },
    async keys() {
      const keys = await run(db, 'readonly', (store) => store.getAllKeys());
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
 * storage is blocked, so it is read inside the guard; any failure to open gives
 * the memory store with available false instead of failing the boot.
 */
export async function openIndexedDbStorage(
  getFactory: () => IDBFactory | undefined = () => globalThis.indexedDB,
): Promise<OpenedStorage> {
  try {
    const factory = getFactory();
    if (factory !== undefined) {
      const db = await openDatabase(factory);
      return { adapter: createIndexedDbAdapter(db), available: true };
    }
  } catch {
    // Fall through to the memory store, which the flag reports.
  }
  return { adapter: createMemoryAdapter(), available: false };
}
