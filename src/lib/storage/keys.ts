// Storage keys, cache keys, and the current schema version. All persisted plan
// data lives under a single versioned root key so a migration runner can reason
// about the whole blob at once. Corrupt blobs are moved aside under a timestamped
// quarantine key. The worker owned response cache lives under a distinct
// kcp:cache: namespace so it never collides with the content owned plan root, per
// the write ownership split.

/** The single root key holding the persisted plan data. */
export const ROOT_KEY = 'kcp:v1';

/** The schema version the current build reads and writes. */
export const CURRENT_SCHEMA_VERSION = 1;

/**
 * Content owned UI preferences such as the language choice. These live under a
 * separate key rather than the plan root so the plan store binding stays
 * deferred and the plan-store-only persistence rule holds. It is disjoint from
 * both the plan root and the worker owned kcp:cache: namespace.
 */
export const PREFS_KEY = 'kcp:prefs';

/**
 * Content owned last search state, one entry per search tab, persisted so the
 * form restores on reopen. Like the preferences key it is disjoint from the plan
 * root and the worker cache namespace, so it never touches the plan-store-only
 * persistence rule.
 */
export const SEARCH_KEY = 'kcp:search';

/**
 * Worker owned install record in storage.local, written once when the extension
 * is first installed and never overwritten. Content only reads it, so the two
 * sides never write the same key.
 */
export const INSTALL_KEY = 'kcp:install';

/**
 * Content owned onboarding record in storage.local: when the welcome showed, when
 * the panel first opened, when the entry toast was turned off, and the local day the
 * search page coach mark was asked to stay away. The worker never writes it.
 */
export const ONBOARDING_KEY = 'kcp:onboarding';

/**
 * Worker owned tab intents in storage.session, which content scripts cannot reach
 * by default. It records which tab the worker opened and why, so a content script
 * mounting in that tab can learn it through the mount handshake. The session area
 * clears when the browser restarts, which bounds a stale intent.
 */
export const TAB_INTENTS_KEY = 'kcp:session:tabIntents';

/** How long a recorded tab intent stays valid before it is ignored and pruned. */
export const TAB_INTENT_TTL_MS = 60 * 1000;

/**
 * Content owned registration kits: per plan, the public course data the prepare action
 * read at a calm time, so the registration pages need no request (ADR-0076).
 */
export const REGKIT_KEY = 'kcp:regkit';

/**
 * Content owned registration checklist marks: per plan and term, the marks the student
 * set by hand on the registration pages. Nothing read from the host page is kept here.
 */
export const CHECKLIST_KEY = 'kcp:checklist';

/**
 * Content owned fill settings (ADR-0078): whether the student turned fill off, and the
 * host builds an actuator refusal latched fill off for, by their public script names.
 */
export const FILL_KEY = 'kcp:regfill';

/**
 * Worker owned host check record (ADR-0079): the part fingerprints of each host app
 * script the worker read, by its public name, so each new build costs one request per
 * browser. Content never reads or writes it.
 */
export const HOST_CHECK_KEY = 'kcp:hostcheck';

/**
 * Web app build stamp: the app version of the web app tab that booted last, which
 * is the build the site serves. The write fence reads it before each plan root
 * write, so a tab still running another build never writes over plans in its own
 * shape. The extension never uses it.
 */
export const WEB_BUILD_KEY = 'kcp:web:build';

/**
 * Web app notice record: when the student closed the first visit notice, so it never
 * shows again. It is kept apart from the onboarding record, whose schema the extension
 * shares, so the extension's record never changes. The extension never uses it.
 */
export const WEB_NOTICE_KEY = 'kcp:web:notice';

/** Key under which a corrupt root blob is preserved for later export. */
export function quarantineKey(timestamp: string): string {
  return `kcp:quarantine:${timestamp}`;
}

/** Namespace prefix for every worker owned response cache entry. */
export const CACHE_PREFIX = 'kcp:cache:';

/** Cache key for a reference endpoint, which has no per request parameters. */
export function refCacheKey(name: string): string {
  return `${CACHE_PREFIX}ref:${name}`;
}

/** Cache key for a teach table result, keyed by a hash of its full query. */
export function teachCacheKey(hash: string): string {
  return `${CACHE_PREFIX}teach:${hash}`;
}

/** Reference data changes rarely, so it is cached for a full day. */
export const REFERENCE_TTL_MS = 24 * 60 * 60 * 1000;

/** Teach table results change during registration, so they cache briefly. */
export const TEACH_TABLE_TTL_MS = 10 * 60 * 1000;
