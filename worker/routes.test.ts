import { describe, expect, it } from 'vitest';
import { upstreamFor } from './params';
import { routeFor, type Route } from './routes';

// The committed addresses each reference route must request, byte for byte, so no
// request value and no builder change can move what the Worker reads.
const REFERENCE_LITERALS: Readonly<Record<string, string>> = {
  '/api/ref/faculty':
    'https://api.reg.kmitl.ac.th/faculty/?function=get-faculty',
  '/api/ref/department':
    'https://api.reg.kmitl.ac.th/department/?function=get-registrar-department',
  '/api/ref/curriculum':
    'https://api.reg.kmitl.ac.th/curriculum/?function=get-curriculum&LEVEL_ID=1',
  '/api/ref/subject-owner':
    'https://api.reg.kmitl.ac.th/reference/?function=get-reference' +
    '&table=TEACH_TABLE_SUBJECT_OWNER' +
    '&select[]=TEACH_TABLE_SUBJECT_OWNER_ID' +
    '&select[]=TEACH_TABLE_SUBJECT_OWNER_NAME_MAIN_PAGE_TH' +
    '&select[]=TEACH_TABLE_SUBJECT_OWNER_NAME_MAIN_PAGE_EN' +
    '&where[]=%7B%22TEACH_TABLE_SUBJECT_TYPE_ID%22%3A%221%22%2C%22TEACH_TABLE_SUBJECT_OWNER_MAIN_PAGE%22%3A%221%22%7D' +
    '&order[]=%7B%22TEACH_TABLE_SUBJECT_OWNER_NAME_MAIN_PAGE_TH%22%3A%22ASC%22%7D',
  '/api/ref/current-term':
    'https://regis.reg.kmitl.ac.th/api/?function=get-year-semester-now&level_id=1',
};

// 2026-11-28 in UTC, inside Buddhist year 2569.
const NOW_MS = Date.UTC(2026, 10, 28, 12);

function requireRoute(path: string): Route {
  const route = routeFor(path);
  if (route === undefined) throw new Error(`no route for ${path}`);
  return route;
}

function upstreamOf(path: string, search = ''): ReturnType<typeof upstreamFor> {
  return upstreamFor(
    requireRoute(path),
    new URL(`https://kcp.cecs.sh${path}${search}`),
    NOW_MS,
  );
}

describe('the route table', () => {
  it('answers exactly six paths', () => {
    for (const path of [
      ...Object.keys(REFERENCE_LITERALS),
      '/api/teach-table',
    ]) {
      expect(routeFor(path)).toBeDefined();
    }
  });

  it.each([
    '/api',
    '/api/',
    '/api/ref',
    '/api/ref/faculty/',
    '/api//ref/faculty',
    '/api/ref/%66aculty',
    '/api/ref%2Ffaculty',
    '/api/teach-table;x',
    '/api/teach-table/',
    '/API/teach-table',
    '/api/ref/Faculty',
  ])('finds no route for %s', (path) => {
    expect(routeFor(new URL(`https://kcp.cecs.sh${path}`).pathname)).toBe(
      undefined,
    );
  });

  it('builds each reference address from its frozen literal', () => {
    for (const [path, literal] of Object.entries(REFERENCE_LITERALS)) {
      expect(upstreamOf(path)).toEqual({
        ok: true,
        url: literal,
        query: '',
        fieldKeys: new Set(),
      });
    }
  });

  it('caps the reference bodies at 1 MiB and the current term at 16 KiB', () => {
    expect(requireRoute('/api/ref/curriculum').capBytes).toBe(1024 * 1024);
    expect(requireRoute('/api/ref/current-term').capBytes).toBe(16 * 1024);
    expect(requireRoute('/api/teach-table').capBytes).toBe(8 * 1024 * 1024);
  });

  it('keeps a teach table copy for a minute and a reference list for a day', () => {
    expect(requireRoute('/api/teach-table').ttlSeconds).toBe(60);
    for (const path of Object.keys(REFERENCE_LITERALS)) {
      expect(requireRoute(path).ttlSeconds).toBe(24 * 60 * 60);
    }
  });

  it('waits on the upstream for less than the client does', () => {
    expect(requireRoute('/api/teach-table').timeoutMs).toBe(43_000);
    expect(requireRoute('/api/ref/faculty').timeoutMs).toBe(13_000);
  });
});

describe('the upstream address', () => {
  it('refuses any query on a reference path', () => {
    for (const search of ['?a=1', '?function=get-reference', '?table=X']) {
      expect(upstreamOf('/api/ref/subject-owner', search)).toEqual({
        ok: false,
        field: 'query',
      });
    }
  });

  it('rebuilds a teach table query in sorted key order', () => {
    const result = upstreamOf(
      '/api/teach-table',
      '?selected_year=2569&mode=by_subject_id&selected_semester=1' +
        '&search_all_faculty=true&search_all_department=true' +
        '&search_all_curriculum=true&search_all_class_year=true' +
        '&selected_subject_id=90641007',
    );
    expect(result).toEqual({
      ok: true,
      url:
        'https://regis.reg.kmitl.ac.th/api/?function=get-teach-table-show' +
        '&mode=by_subject_id&search_all_class_year=true' +
        '&search_all_curriculum=true&search_all_department=true' +
        '&search_all_faculty=true&selected_semester=1' +
        '&selected_subject_id=90641007&selected_year=2569',
      query:
        'mode=by_subject_id&search_all_class_year=true' +
        '&search_all_curriculum=true&search_all_department=true' +
        '&search_all_faculty=true&selected_semester=1' +
        '&selected_subject_id=90641007&selected_year=2569',
      fieldKeys: new Set([
        'mode',
        'selected_year',
        'selected_semester',
        'search_all_faculty',
        'search_all_department',
        'search_all_curriculum',
        'search_all_class_year',
        'selected_subject_id',
      ]),
    });
  });

  const OWNER =
    '?mode=by_subject_owner_id&selected_year=2569&selected_semester=1' +
    '&search_all_faculty=true&selected_subject_owner_id=32';

  it('accepts the owner query without a faculty', () => {
    expect(upstreamOf('/api/teach-table', OWNER).ok).toBe(true);
  });

  it.each([
    [
      'a smuggled function in a value',
      '&selected_faculty=01%26function%3Dget-reference',
    ],
    ['an encoded fragment', '&selected_faculty=01%23x'],
    ['a plus sign', '&selected_faculty=0+1'],
    ['a null byte', '&selected_faculty=01%00'],
    ['a value with a space', '&selected_faculty=0%201'],
    ['a repeated key', '&search_all_faculty=false'],
    ['a client function key', '&function=get-reference'],
    ['an unknown key', '&table=TEACH_TABLE_SUBJECT_OWNER'],
  ])('refuses %s before any fetch', (_name, extra) => {
    const result = upstreamOf('/api/teach-table', `${OWNER}${extra}`);
    expect(result.ok).toBe(false);
  });

  it('refuses a query with no mode or an empty one', () => {
    expect(upstreamOf('/api/teach-table')).toEqual({
      ok: false,
      field: 'mode',
    });
    expect(upstreamOf('/api/teach-table', '?mode=')).toEqual({
      ok: false,
      field: 'query',
    });
  });
});
