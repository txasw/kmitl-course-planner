// The host check's verdict on the page's build (ADR-0079, ADR-0081), the one shape the
// worker answers with and the helper reads: one verdict per companion page, each from
// that page's own parts, so a build verified for one page is never trusted on the other.
// Tested is the exact script name pair KCP was tested against on that page. Verified is
// an app script whose every part of that page has the fingerprint of a build tested
// there, beside a tested vendor script. Every other verdict keeps fill off with the
// untested build sentence: a part that differs, a page KCP could not read, a check that
// could not run, or a vendor script KCP was not tested with.

import { z } from 'zod';
import { PART_IDS, type FingerprintPage } from './fingerprint/partIds';

export const pageVerdictSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('tested') }),
  z.object({ status: z.literal('verified') }),
  z.object({
    status: z.literal('mismatch'),
    parts: z.array(z.enum(PART_IDS)).max(PART_IDS.length),
  }),
  z.object({ status: z.literal('unreadable') }),
  z.object({ status: z.literal('failed') }),
  z.object({ status: z.literal('untestedVendor') }),
]);

export type PageVerdict = z.infer<typeof pageVerdictSchema>;

export const hostBuildVerdictSchema = z.object({
  preRegistration: pageVerdictSchema,
  registration: pageVerdictSchema,
}) satisfies z.ZodType<Record<FingerprintPage, PageVerdict>>;

export type HostBuildVerdict = z.infer<typeof hostBuildVerdictSchema>;

/** The same verdict for every page, for an outcome that is not of one page. */
export function everyPage(verdict: PageVerdict): HostBuildVerdict {
  return { preRegistration: verdict, registration: verdict };
}

/** Whether a page's verdict lets the observer and fill treat the build as tested. */
export function isTrusted(verdict: PageVerdict): boolean {
  return verdict.status === 'tested' || verdict.status === 'verified';
}
