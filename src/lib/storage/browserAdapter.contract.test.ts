// The shared adapter contract over the extension adapter, with storage.local faked
// by an area that copies each value through JSON, so a read is never the caller's
// object, as in the real area. The fake models the store only for JSON shaped
// values, which is all the contract covers, so the web adapter is held to the
// behaviour the extension already has without claiming how storage.local treats
// any other value.

import { vi } from 'vitest';
import { describeStorageAdapterContract } from '../../../tests/support/storageAdapterContract';

const { area } = vi.hoisted(() => {
  const data = new Map<string, string>();
  const parse = (text: string): unknown => {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  };
  return {
    area: {
      data,
      get(key: string | null) {
        const entries = [...data].filter(
          ([stored]) => key === null || stored === key,
        );
        return Promise.resolve(
          Object.fromEntries(
            entries.map(([stored, text]) => [stored, parse(text)]),
          ),
        );
      },
      set(items: Record<string, unknown>) {
        for (const [key, value] of Object.entries(items)) {
          data.set(key, JSON.stringify(value));
        }
        return Promise.resolve();
      },
      remove(key: string) {
        data.delete(key);
        return Promise.resolve();
      },
    },
  };
});
vi.mock('wxt/browser', () => ({ browser: { storage: { local: area } } }));

import { createBrowserStorageAdapter } from './browserAdapter';

describeStorageAdapterContract('browser', {
  open() {
    area.data.clear();
    return Promise.resolve(createBrowserStorageAdapter());
  },
  reopen() {
    return Promise.resolve(createBrowserStorageAdapter());
  },
});
