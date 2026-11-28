// The web app's notice record: when the student closed the first visit notice, so the
// notice shows once (ADR-0080). It lives under its own web key with its own schema,
// read and written only by the web root, so the onboarding record the extension shares
// keeps its schema. A read validates through Zod, and an absent or unreadable record
// reads as not closed, so the worst a damaged record does is show the notice again.

import { z } from 'zod';
import { WEB_NOTICE_KEY } from '@/lib/storage/keys';
import type { StorageAdapter } from '@/lib/storage/repo';

export const noticeRecordSchema = z.object({
  schemaVersion: z.literal(1),
  firstVisitClosedAt: z.iso.datetime(),
});
export type NoticeRecord = z.infer<typeof noticeRecordSchema>;

export interface NoticeRepository {
  /** Whether the student closed the first visit notice before. */
  firstVisitClosed(): Promise<boolean>;
  /** Records that the student closed the first visit notice at the given time. */
  closeFirstVisit(at: string): Promise<void>;
}

export function createNoticeRepository(
  adapter: StorageAdapter,
): NoticeRepository {
  return {
    async firstVisitClosed() {
      const parsed = noticeRecordSchema.safeParse(
        await adapter.get(WEB_NOTICE_KEY),
      );
      return parsed.success;
    },
    async closeFirstVisit(at) {
      const record: NoticeRecord = {
        schemaVersion: 1,
        firstVisitClosedAt: at,
      };
      await adapter.set(WEB_NOTICE_KEY, record);
    },
  };
}
