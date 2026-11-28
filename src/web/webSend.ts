// The web app's send. The extension carries a message from the panel to its background
// worker; the web app has no worker, so the same router runs in the page with the shared
// core handlers over a page gateway, whose fetch goes to the same origin proxy only.
// Request and reply are each copied as JSON, as Chrome's runtime messaging copies them,
// so a value that crosses this send comes back the same in both products. The router
// checks the sender id, so the transport names one fixed id for the page.

import { createCacheStore } from '@/lib/api/cache';
import { createCoreHandlers } from '@/lib/api/coreHandlers';
import { createDefaultEnv, createGateway } from '@/lib/api/gateway';
import { createProxyFetch } from '@/lib/api/proxyFetch';
import type { GatewayEnv } from '@/lib/api/types';
import {
  createSend,
  type CoreSend,
  type Transport,
} from '@/lib/messaging/envelope';
import {
  coreRequestMessageSchema,
  type CoreRequestMessage,
  type CoreResponseMap,
} from '@/lib/messaging/protocol';
import { createRouter } from '@/lib/messaging/router';
import type { StorageAdapter } from '@/lib/storage/repo';

const PAGE_SENDER_ID = 'kcp-web-page';

// The lib types say stringify always gives a string, but it gives undefined for a top
// level undefined, which is what the router answers for a message it drops.
function stringify(value: unknown): string | undefined {
  return JSON.stringify(value);
}

function copyAsJson(value: unknown): unknown {
  const text = stringify(value);
  if (text === undefined) return undefined;
  const copy: unknown = JSON.parse(text);
  return copy;
}

export interface WebSendDeps {
  /** The store the response cache keeps its entries in. */
  adapter: StorageAdapter;
  /** The page's own fetch, which the proxy fetch wraps; the real one by default. */
  env?: GatewayEnv;
}

/** The send over the core protocol, answered in the page through the proxy. */
export function createWebSend({
  adapter,
  env = createDefaultEnv(),
}: WebSendDeps): CoreSend {
  const gateway = createGateway({
    cache: createCacheStore(adapter),
    env: { ...env, fetch: createProxyFetch(env.fetch) },
  });
  const router = createRouter<CoreRequestMessage, CoreResponseMap>({
    schema: coreRequestMessageSchema,
    handlers: createCoreHandlers(gateway),
    runtimeId: PAGE_SENDER_ID,
  });
  const transport: Transport = async (message) =>
    copyAsJson(await router(copyAsJson(message), { id: PAGE_SENDER_ID }));
  return createSend<CoreRequestMessage, CoreResponseMap>(
    transport,
    'the in page course service',
  );
}
