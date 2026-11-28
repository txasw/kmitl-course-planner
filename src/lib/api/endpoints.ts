// Descriptors for every endpoint. Each descriptor pairs an endpoint's upstream
// address from upstream.ts with the schema that validates its response, its cache
// ttl, and its cache key. Reference endpoints are parameter free and cache under a
// static key. The teach table endpoint takes a query, whose flags serialize to
// string booleans, and caches under a hash of its full parameter set.

import type { z } from 'zod';
import {
  currentTermSchema,
  curriculumListSchema,
  departmentListSchema,
  facultyListSchema,
  subjectOwnerListSchema,
  teachTableResponseSchema,
  type RawCurrentTerm,
  type RawCurriculum,
  type RawDepartment,
  type RawFaculty,
  type RawSubjectOwner,
} from '../domain/schemas';
import type { TeachTableQuery } from '../messaging/protocol';
import {
  REFERENCE_TTL_MS,
  TEACH_TABLE_TTL_MS,
  refCacheKey,
  teachCacheKey,
} from '../storage/keys';
import { DEFAULT_TIMEOUT_MS } from './http';
import { hashKey, stableParamString } from './cache';
import {
  REFERENCE_UPSTREAMS,
  TEACH_TABLE_FUNCTION,
  teachTableUpstreamUrl,
} from './upstream';

// Reference lists are small and fixed, so they keep the default budget. The teach
// table endpoint is raised because a large category or all curricula query returns a
// multi megabyte payload whose download, not its parsing, exceeds the default: parse,
// validate, and normalize together are a few milliseconds even on a 499 row capture,
// so the overrun is network time. The 8 second slow notice with a cancel gives the
// user control long before this hard backstop. Confirm the live time to first byte
// and download split with the debug request log instrumentation.
const REFERENCE_TIMEOUT_MS = DEFAULT_TIMEOUT_MS;
export const TEACH_TABLE_TIMEOUT_MS = 45_000;

export interface ReferenceEndpoint<T> {
  /** Function name used for the request log and the audit context. */
  endpoint: string;
  url: string;
  schema: z.ZodType<T>;
  ttlMs: number;
  cacheKey: string;
  timeoutMs: number;
}

export const facultyEndpoint: ReferenceEndpoint<RawFaculty[]> = {
  endpoint: REFERENCE_UPSTREAMS.faculty.functionName,
  url: REFERENCE_UPSTREAMS.faculty.url,
  schema: facultyListSchema,
  ttlMs: REFERENCE_TTL_MS,
  cacheKey: refCacheKey('faculty'),
  timeoutMs: REFERENCE_TIMEOUT_MS,
};

export const departmentEndpoint: ReferenceEndpoint<RawDepartment[]> = {
  endpoint: REFERENCE_UPSTREAMS.department.functionName,
  url: REFERENCE_UPSTREAMS.department.url,
  schema: departmentListSchema,
  ttlMs: REFERENCE_TTL_MS,
  cacheKey: refCacheKey('department'),
  timeoutMs: REFERENCE_TIMEOUT_MS,
};

export const curriculumEndpoint: ReferenceEndpoint<RawCurriculum[]> = {
  endpoint: REFERENCE_UPSTREAMS.curriculum.functionName,
  url: REFERENCE_UPSTREAMS.curriculum.url,
  schema: curriculumListSchema,
  ttlMs: REFERENCE_TTL_MS,
  cacheKey: refCacheKey('curriculum'),
  timeoutMs: REFERENCE_TIMEOUT_MS,
};

export const subjectOwnerEndpoint: ReferenceEndpoint<RawSubjectOwner[]> = {
  endpoint: REFERENCE_UPSTREAMS.subjectOwner.functionName,
  url: REFERENCE_UPSTREAMS.subjectOwner.url,
  schema: subjectOwnerListSchema,
  ttlMs: REFERENCE_TTL_MS,
  cacheKey: refCacheKey('subjectOwner'),
  timeoutMs: REFERENCE_TIMEOUT_MS,
};

// The current registration term changes only at a term boundary, so it shares the
// reference ttl.
export const currentTermEndpoint: ReferenceEndpoint<RawCurrentTerm> = {
  endpoint: REFERENCE_UPSTREAMS.currentTerm.functionName,
  url: REFERENCE_UPSTREAMS.currentTerm.url,
  schema: currentTermSchema,
  ttlMs: REFERENCE_TTL_MS,
  cacheKey: refCacheKey('currentTerm'),
  timeoutMs: REFERENCE_TIMEOUT_MS,
};

/** The teach table query params, with the search_all_* flags as string booleans. */
export function teachTableParams(
  query: TeachTableQuery,
): Record<string, string> {
  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(query)) {
    // An omitted optional field such as selected_faculty for an all faculties
    // search carries no value and is not sent.
    if (value === undefined) {
      continue;
    }
    params[key] = typeof value === 'boolean' ? String(value) : value;
  }
  return params;
}

export function teachTableUrl(query: TeachTableQuery): string {
  return teachTableUpstreamUrl(teachTableParams(query));
}

export function teachTableCacheKey(query: TeachTableQuery): string {
  const canonical = `${TEACH_TABLE_FUNCTION}&${stableParamString(teachTableParams(query))}`;
  return teachCacheKey(hashKey(canonical));
}

export const teachTableEndpoint = {
  endpoint: TEACH_TABLE_FUNCTION,
  schema: teachTableResponseSchema,
  ttlMs: TEACH_TABLE_TTL_MS,
  timeoutMs: TEACH_TABLE_TIMEOUT_MS,
} as const;
