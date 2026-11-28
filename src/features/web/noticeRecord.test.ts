import { describe, expect, it } from 'vitest';
import { ONBOARDING_KEY, WEB_NOTICE_KEY } from '@/lib/storage/keys';
import { createMemoryStorage } from '../../../tests/support/memoryStorage';
import { createNoticeRepository } from './noticeRecord';

const AT = '2026-11-29T03:00:00.000Z';

describe('createNoticeRepository', () => {
  it('reads an absent record as not closed', async () => {
    const repo = createNoticeRepository(createMemoryStorage());
    expect(await repo.firstVisitClosed()).toBe(false);
  });

  it('records the close under the web notice key alone', async () => {
    const storage = createMemoryStorage();
    const repo = createNoticeRepository(storage);
    await repo.closeFirstVisit(AT);
    expect(storage.store).toEqual({
      [WEB_NOTICE_KEY]: { schemaVersion: 1, firstVisitClosedAt: AT },
    });
    expect(storage.store[ONBOARDING_KEY]).toBeUndefined();
    expect(await repo.firstVisitClosed()).toBe(true);
  });

  it('reads a damaged record as not closed', async () => {
    for (const value of [
      'closed',
      { schemaVersion: 1 },
      { schemaVersion: 2, firstVisitClosedAt: AT },
      { schemaVersion: 1, firstVisitClosedAt: 'yesterday' },
    ]) {
      const repo = createNoticeRepository(
        createMemoryStorage({ [WEB_NOTICE_KEY]: value }),
      );
      expect(await repo.firstVisitClosed()).toBe(false);
    }
  });
});
