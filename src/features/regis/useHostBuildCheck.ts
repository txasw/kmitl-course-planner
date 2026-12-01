// Asks the worker's host check about the page's host build (ADR-0079, ADR-0081), once per
// document, when the student is on a companion page, pre registration or regular
// registration, and its script names are not an exact pair tested on that page beside a
// tested vendor script. The verdict holds a result for each page, so a student who moves
// between the two pages is not asked about the same build again. The observer and fill
// that read it run on those pages alone, so on any other route, the planner's included,
// nothing is sent; the check holds to the route itself as well as through the hook. Only
// the two public script names are sent.
// A reply that is not a well formed verdict, no reply, or a reply that does not arrive in
// time reads as a check that could not run, which keeps fill off with the untested build
// sentence, so the checking state always ends.

import { useEffect } from 'react';
import { everyPage, type HostBuildVerdict } from '@/lib/regis/buildVerdict';
import { hostBuildReplySchema } from '@/lib/regis/protocol';
import type { TypedSend } from '@/lib/messaging/sendTyped';
import { buildKey, checkablePair } from '@/lib/regis/hostBuild';
import { companionRoute } from '@/lib/routing/registrationRoute';
import { readLocationHash } from '@/features/shell/hostLocation';
import { buildCheckStore } from './host/buildCheckStore';
import { readScriptNames } from './host/hostDom';
import { useCompanionRoute } from './useCompanion';

/**
 * How long the helper waits for the worker's answer before it reads the check as one
 * that could not run: the worker's one request may take up to 20 s, and reading the
 * script for both pages takes a few seconds more on a slow machine.
 */
export const HOST_CHECK_REPLY_MS = 45_000;

const FAILED: HostBuildVerdict = everyPage({ status: 'failed' });

/** The worker's verdict, or the failed one when the reply is malformed or late. */
async function askWorker(
  send: TypedSend,
  pair: { app: string; vendors: string },
): Promise<HostBuildVerdict> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<HostBuildVerdict>((resolve) => {
    timer = setTimeout(() => {
      resolve(FAILED);
    }, HOST_CHECK_REPLY_MS);
  });
  const answer = send({ type: 'regis/hostBuild', ...pair }).then(
    (reply) => {
      const parsed = hostBuildReplySchema.safeParse(reply);
      return parsed.success ? parsed.data.value : FAILED;
    },
    () => FAILED,
  );
  try {
    return await Promise.race([answer, late]);
  } finally {
    clearTimeout(timer);
  }
}

export async function checkHostBuild(
  send: TypedSend,
  names: readonly string[],
  hash: string,
): Promise<void> {
  const page = companionRoute(hash);
  if (page === null) return;
  const pair = checkablePair(names, page);
  const key = buildKey(names);
  if (pair === null || key === null) return;
  if (buildCheckStore.getState().check?.key === key) return;
  buildCheckStore.setState({ check: { key, verdict: null } });
  const verdict = await askWorker(send, pair);
  buildCheckStore.setState({ check: { key, verdict } });
}

export function useHostBuildCheck(send: TypedSend): void {
  const route = useCompanionRoute();
  useEffect(() => {
    if (route !== null) {
      void checkHostBuild(send, readScriptNames(document), readLocationHash());
    }
  }, [route, send]);
}
