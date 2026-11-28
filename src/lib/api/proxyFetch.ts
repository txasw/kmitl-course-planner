// The fetch the web app's gateway runs instead of reaching KMITL. It maps each upstream
// address the shared gateway asks for onto its same origin proxy path, so the gateway,
// its cache, and its retry policy stay shared and unchanged. A reference address must
// equal its constant exactly; a teach table address keeps its parameters, sorted, and
// the proxy checks them again. Any other address answers a synthetic 403 at once and
// never touches the network, which the shared policy treats as final. No status is
// rewritten: a proxy busy answer is a 429 the policy never retries, and the search
// error mapping shows it as the busy message.

import {
  CLIENT_HEADER,
  CLIENT_ID,
  REFERENCE_PROXY_PATHS,
  TEACH_TABLE_PROXY_PATH,
} from './proxyContract';
import {
  REFERENCE_NAMES,
  REFERENCE_UPSTREAMS,
  teachTableUpstreamParams,
} from './upstream';

const REFERENCE_PATH_BY_URL: ReadonlyMap<string, string> = new Map(
  REFERENCE_NAMES.map((name) => [
    REFERENCE_UPSTREAMS[name].url,
    REFERENCE_PROXY_PATHS[name],
  ]),
);

function addressOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  return input instanceof URL ? input.href : input.url;
}

// A Request input carries its own abort signal, which an init signal overrides as it
// does for fetch itself, so the caller's abort reaches the proxy request either way.
function signalOf(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
): AbortSignal | null {
  return init?.signal ?? (input instanceof Request ? input.signal : null);
}

/** The same origin proxy path for an upstream address, or null when it has none. */
function proxyPathFor(address: string): string | null {
  const referencePath = REFERENCE_PATH_BY_URL.get(address);
  if (referencePath !== undefined) {
    return referencePath;
  }
  const params = teachTableUpstreamParams(address);
  if (params === null) {
    return null;
  }
  params.sort();
  const query = params.toString();
  return query === ''
    ? TEACH_TABLE_PROXY_PATH
    : `${TEACH_TABLE_PROXY_PATH}?${query}`;
}

/** Wrap a fetch so every request goes to the proxy with the client header. */
export function createProxyFetch(inner: typeof fetch): typeof fetch {
  return (input, init) => {
    const path = proxyPathFor(addressOf(input));
    if (path === null) {
      return Promise.resolve(new Response(null, { status: 403 }));
    }
    return inner(path, {
      method: 'GET',
      headers: { Accept: 'application/json', [CLIENT_HEADER]: CLIENT_ID },
      signal: signalOf(input, init),
    });
  };
}
