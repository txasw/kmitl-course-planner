import { describe, expect, it, vi } from 'vitest';
import { REFERENCE_NAMES, REFERENCE_UPSTREAMS } from '../src/lib/api/upstream';
import { createEgress, EgressRefusedError, isAllowedUpstream } from './egress';

// 2026-11-28 in UTC, inside Buddhist year 2569.
const NOW_MS = Date.UTC(2026, 10, 28, 12);

const TEACH_TABLE =
  'https://regis.reg.kmitl.ac.th/api/?function=get-teach-table-show';
const OWNER_QUERY =
  '&mode=by_subject_owner_id&search_all_faculty=true&selected_semester=1' +
  '&selected_subject_owner_id=32&selected_year=2569';

function stubFetch(): ReturnType<typeof vi.fn<typeof fetch>> {
  return vi.fn<typeof fetch>(() => Promise.resolve(new Response('[]')));
}

describe('the egress allowlist', () => {
  it('allows each reference address exactly', () => {
    for (const name of REFERENCE_NAMES) {
      expect(isAllowedUpstream(REFERENCE_UPSTREAMS[name].url, NOW_MS)).toBe(
        true,
      );
    }
  });

  it('allows a checked teach table query in sorted order', () => {
    expect(isAllowedUpstream(`${TEACH_TABLE}${OWNER_QUERY}`, NOW_MS)).toBe(
      true,
    );
  });

  it.each([
    [
      'another origin',
      `https://example.test/api/?function=get-teach-table-show${OWNER_QUERY}`,
    ],
    [
      'plain http',
      `http://regis.reg.kmitl.ac.th/api/?function=get-teach-table-show${OWNER_QUERY}`,
    ],
    [
      'a port',
      `https://regis.reg.kmitl.ac.th:8443/api/?function=get-teach-table-show${OWNER_QUERY}`,
    ],
    [
      'user info',
      `https://kcp@regis.reg.kmitl.ac.th/api/?function=get-teach-table-show${OWNER_QUERY}`,
    ],
    [
      'another path',
      `https://regis.reg.kmitl.ac.th/api/x/?function=get-teach-table-show${OWNER_QUERY}`,
    ],
    [
      'a second function',
      `${TEACH_TABLE}&function=get-reference${OWNER_QUERY}`,
    ],
    [
      'another function',
      `https://regis.reg.kmitl.ac.th/api/?function=get-reference${OWNER_QUERY}`,
    ],
    ['a fragment', `${TEACH_TABLE}${OWNER_QUERY}#x`],
    [
      'an unsorted query',
      `${TEACH_TABLE}&selected_year=2569&mode=by_subject_owner_id&search_all_faculty=true&selected_semester=1&selected_subject_owner_id=32`,
    ],
    [
      'a key the mode does not take',
      `${TEACH_TABLE}${OWNER_QUERY}&table=TEACH_TABLE_SUBJECT_OWNER`,
    ],
    [
      'a value outside its format',
      `${TEACH_TABLE}${OWNER_QUERY.replace('=32', '=3%262')}`,
    ],
    ['no query at all', TEACH_TABLE],
    [
      'a reference address with a suffix',
      `${REFERENCE_UPSTREAMS.faculty.url}&x=1`,
    ],
    [
      'another reference table',
      'https://api.reg.kmitl.ac.th/reference/?function=get-reference&table=OTHER',
    ],
    ['text that is not an address', 'not a url'],
  ])('refuses %s', (_name, address) => {
    expect(isAllowedUpstream(address, NOW_MS)).toBe(false);
  });
});

describe('createEgress', () => {
  it('sends a new GET with only an Accept header', async () => {
    const inner = stubFetch();
    const egress = createEgress(inner, () => NOW_MS);
    await egress(REFERENCE_UPSTREAMS.curriculum.url, 13_000);
    const [request] = inner.mock.calls[0] ?? [];
    if (!(request instanceof Request)) throw new Error('no request sent');
    expect(request.url).toBe(REFERENCE_UPSTREAMS.curriculum.url);
    expect(request.method).toBe('GET');
    expect(request.redirect).toBe('manual');
    expect(request.cache).toBe('no-store');
    expect([...request.headers.entries()]).toEqual([
      ['accept', 'application/json'],
    ]);
    expect(request.signal.aborted).toBe(false);
  });

  it('refuses an address off the allowlist without a call', async () => {
    const inner = stubFetch();
    const egress = createEgress(inner, () => NOW_MS);
    await expect(
      egress(`${TEACH_TABLE}&function=get-reference${OWNER_QUERY}`, 43_000),
    ).rejects.toBeInstanceOf(EgressRefusedError);
    expect(inner).not.toHaveBeenCalled();
  });

  it('aborts the request when the route wait runs out', async () => {
    const timer = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(timer.signal);
    try {
      const inner = stubFetch();
      const egress = createEgress(inner, () => NOW_MS);
      await egress(REFERENCE_UPSTREAMS.faculty.url, 13_000);
      expect(timeout).toHaveBeenCalledWith(13_000);
      const [request] = inner.mock.calls[0] ?? [];
      if (!(request instanceof Request)) throw new Error('no request sent');
      timer.abort();
      expect(request.signal.aborted).toBe(true);
    } finally {
      timeout.mockRestore();
    }
  });
});
