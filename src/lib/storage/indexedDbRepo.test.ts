// The plan repository and the response cache run once over the IndexedDB adapter,
// so migration, refusal, quarantine, and a large search response behave on the web
// as they do over the extension store.

import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { makePlan } from '../../../tests/support/domain-builders';
import { loadFixture } from '../../../tests/support/fixtures';
import { putRaw } from '../../../tests/support/rawIndexedDb';
import { createCacheStore } from '../api/cache';
import { openIndexedDbStorage } from './indexedDbAdapter';
import { ROOT_KEY, quarantineKey, teachCacheKey } from './keys';
import { createPlanRepository, emptyRoot, type StorageAdapter } from './repo';

let factory: IDBFactory;

async function open(): Promise<StorageAdapter> {
  return (await openIndexedDbStorage(() => factory)).adapter;
}

beforeEach(() => {
  factory = new IDBFactory();
});

describe('the plan repository over IndexedDB', () => {
  it('saves a root and loads it after a reopen', async () => {
    const root = {
      ...emptyRoot(),
      plans: [makePlan()],
      activePlanId: 'plan-1',
    };
    expect((await createPlanRepository(await open()).save(root)).ok).toBe(true);
    const outcome = await createPlanRepository(await open()).load();
    expect(outcome).toEqual({ status: 'ok', root });
  });

  it('applies migrations for an older stored schema', async () => {
    const adapter = await open();
    await adapter.set(ROOT_KEY, { schemaVersion: 0, plans: [] });
    const outcome = await createPlanRepository(adapter, {
      migrations: [{ to: 1, migrate: () => ({ schemaVersion: 1, plans: [] }) }],
    }).load();
    expect(outcome.status).toBe('ok');
  });

  it('refuses a newer schema and leaves it stored', async () => {
    const adapter = await open();
    const newer = { schemaVersion: 999, plans: [] };
    await adapter.set(ROOT_KEY, newer);
    expect((await createPlanRepository(adapter).load()).status).toBe('refused');
    expect(await adapter.get(ROOT_KEY)).toEqual(newer);
  });

  it('quarantines a root that is not JSON and starts fresh', async () => {
    const adapter = await open();
    await putRaw(factory, ROOT_KEY, '{"schemaVersion":');
    const outcome = await createPlanRepository(adapter, {
      now: () => 'T0',
    }).load();
    expect(outcome.status).toBe('quarantined');
    expect(await adapter.get(quarantineKey('T0'))).toBe('{"schemaVersion":');
    expect(await adapter.get(ROOT_KEY)).toEqual(emptyRoot());
  });

  it('quarantines an invalid plan and keeps the valid ones', async () => {
    const adapter = await open();
    const valid = makePlan({ id: 'good' });
    await adapter.set(ROOT_KEY, {
      schemaVersion: 1,
      plans: [valid, { id: 'bad' }],
    });
    const outcome = await createPlanRepository(adapter, {
      now: () => 'T1',
    }).load();
    expect(outcome.status).toBe('quarantined');
    expect(await adapter.get(quarantineKey('T1'))).toEqual([{ id: 'bad' }]);
    expect(await adapter.get(ROOT_KEY)).toEqual({
      schemaVersion: 1,
      plans: [valid],
      activePlanId: null,
    });
  });
});

describe('the response cache over IndexedDB', () => {
  it('keeps the 1.7 MB subject id capture and reads it back from storage', async () => {
    const capture = loadFixture('teach-table.by_subject_id.capture.json');
    const key = teachCacheKey('capture');
    const times = { fetchedAt: 1_000, expiresAt: 10_000 };
    await createCacheStore(await open()).set(key, capture, times);
    const hit = await createCacheStore(await open()).get(key, 2_000);
    expect(hit).toEqual({
      value: capture,
      source: 'storage',
      fetchedAt: 1_000,
    });
  });
});
