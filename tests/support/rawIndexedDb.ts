// Direct access to the web app's IndexedDB store in tests, for a value written by
// some other writer than the adapter, such as a blob that is not JSON.

import {
  DATABASE_NAME,
  DATABASE_VERSION,
  STORE_NAME,
} from '@/lib/storage/indexedDbAdapter';

export function settle<T>(start: () => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const pending = start();
    pending.onsuccess = () => {
      resolve(pending.result);
    };
    pending.onerror = () => {
      reject(new Error('fake IndexedDB request failed'));
    };
  });
}

export async function putRaw(
  factory: IDBFactory,
  key: string,
  value: unknown,
): Promise<void> {
  const db = await settle(() => factory.open(DATABASE_NAME, DATABASE_VERSION));
  await settle(() =>
    db
      .transaction(STORE_NAME, 'readwrite')
      .objectStore(STORE_NAME)
      .put(value, key),
  );
  db.close();
}
