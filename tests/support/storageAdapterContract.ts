// The behaviour every key value storage adapter shares, run as one suite over each
// adapter so the extension store and the web store cannot drift. The JSON cases pin
// what Chrome's storage.local does to a value: an undefined property is dropped, a
// date becomes its string, and what comes back is a copy, never the caller's object.

import { describe, expect, it } from 'vitest';
import type { StorageAdapter } from '@/lib/storage/repo';

export interface StorageAdapterSubject {
  /** Opens an adapter over a fresh, empty store. */
  open(): Promise<StorageAdapter>;
  /**
   * Opens a second adapter over the store the last open made, as a reload does.
   * Absent for a store that lasts only in memory.
   */
  reopen?: () => Promise<StorageAdapter>;
}

export function describeStorageAdapterContract(
  name: string,
  subject: StorageAdapterSubject,
): void {
  describe(`${name} storage adapter contract`, () => {
    it('round trips a nested value', async () => {
      const adapter = await subject.open();
      const value = { plans: [{ id: 'a', entries: [1, 2] }], name: 'ตาราง 1' };
      await adapter.set('kcp:v1', value);
      expect(await adapter.get('kcp:v1')).toEqual(value);
    });

    it('reads an absent key as undefined', async () => {
      const adapter = await subject.open();
      expect(await adapter.get('missing')).toBeUndefined();
    });

    it('overwrites a stored value', async () => {
      const adapter = await subject.open();
      await adapter.set('k', { a: 1 });
      await adapter.set('k', { b: 2 });
      expect(await adapter.get('k')).toEqual({ b: 2 });
    });

    it('removes a key, and removing an absent key does nothing', async () => {
      const adapter = await subject.open();
      await adapter.set('k', 1);
      await adapter.remove('k');
      await adapter.remove('never-set');
      expect(await adapter.get('k')).toBeUndefined();
    });

    it('lists every stored key', async () => {
      const adapter = await subject.open();
      await adapter.set('kcp:v1', {});
      await adapter.set('kcp:cache:ref:faculty', {});
      expect([...((await adapter.keys?.()) ?? [])].sort()).toEqual([
        'kcp:cache:ref:faculty',
        'kcp:v1',
      ]);
    });

    it('drops an undefined property and stores a date as its string', async () => {
      const adapter = await subject.open();
      const at = new Date('2026-11-28T04:30:00.000Z');
      await adapter.set('k', { kept: 1, dropped: undefined, at });
      const stored = await adapter.get('k');
      expect(stored).toStrictEqual({ kept: 1, at: '2026-11-28T04:30:00.000Z' });
    });

    it('keeps the stored copy apart from the caller and the reader', async () => {
      const adapter = await subject.open();
      const value = { list: [1] };
      await adapter.set('k', value);
      value.list.push(2);
      const first = await adapter.get('k');
      expect(first).toEqual({ list: [1] });
      expect(first).not.toBe(await adapter.get('k'));
    });

    const { reopen } = subject;
    if (reopen !== undefined) {
      it('keeps values across a reopen', async () => {
        const adapter = await subject.open();
        await adapter.set('kcp:v1', { schemaVersion: 1, plans: [] });
        const again = await reopen();
        expect(await again.get('kcp:v1')).toEqual({
          schemaVersion: 1,
          plans: [],
        });
      });
    }
  });
}
