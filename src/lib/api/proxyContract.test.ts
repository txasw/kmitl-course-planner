import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { loadFixture } from '../../../tests/support/fixtures';
import {
  curriculumListSchema,
  departmentListSchema,
  facultyListSchema,
  subjectOwnerListSchema,
  teachTableResponseSchema,
} from '../domain/schemas';
import type { TeachTableQuery } from '../messaging/protocol';
import { sourceQueryToQuery, toSourceQuery } from '../planner/sourceQuery';
import { buddhistYears, type Term } from '../routing/academicTerms';
import {
  ALL_OPTION,
  CLASS_YEARS,
  buildCategoryQuery,
  buildClassQuery,
  buildSubjectIdQuery,
} from '../search/formState';
import { teachTableParams } from './endpoints';
import {
  CLIENT_HEADER,
  CLIENT_ID,
  MAX_QUERY_LENGTH,
  PROXY_ANSWERS,
  PROXY_ERROR_CODES,
  REFERENCE_PROXY_PATHS,
  TEACH_TABLE_PROXY_PATH,
  parseTeachTableQuery,
  teachTableModeKeys,
} from './proxyContract';
import { REFERENCE_NAMES } from './upstream';

// 28 November 2026 in UTC, Buddhist year 2569, so the forms offer 2560 through 2570.
const NOW = Date.UTC(2026, 10, 28, 12);

const faculties = facultyListSchema.parse(loadFixture('faculty.capture.json'));
const departments = departmentListSchema.parse(
  loadFixture('department.capture.json'),
);
const curricula = curriculumListSchema.parse(
  loadFixture('curriculum.level1.capture.json'),
);
const owners = subjectOwnerListSchema.parse(
  loadFixture('subject-owner.capture.json'),
);
const subjectIds = teachTableResponseSchema
  .parse(loadFixture('teach-table.by_subject_id.capture.json'))
  .flatMap((group) => group.teachtable)
  .flatMap((type) => type.data)
  .map((row) => row.subject_id);

const TERM: Term = { year: '2569', semester: '1' };

// The diagnostics reports captured from the live site record the exact params each
// search sent, which are the params a plan entry stores and replays.
const LIVE_REQUEST_REPORTS = [
  'teach-table.all-curricula-null-teachtime-str.report-1.json',
  'teach-table.all-curricula-null-teachtime-str.report-2.json',
  'teach-table.unscheduled-row.report-1.json',
  'teach-table.unscheduled-row.report-2.json',
];
const liveReportSchema = z.object({
  request: z.object({ params: z.record(z.string(), z.string()) }),
});

/** Every query the three search forms can build from the captured reference lists. */
function builderQueries(): TeachTableQuery[] {
  const queries: TeachTableQuery[] = [];
  for (const classYear of CLASS_YEARS) {
    for (const department of departments) {
      queries.push(
        buildClassQuery(TERM, {
          faculty: department.faculty_id,
          department: department.department_id,
          curriculum: ALL_OPTION,
          classYear,
        }),
      );
    }
  }
  for (const curriculum of curricula) {
    queries.push(
      buildClassQuery(TERM, {
        faculty: curriculum.FACULTY_ID,
        department: '05',
        curriculum: curriculum.REGISTRAR_CURRICULUM2_ID,
        classYear: '1',
      }),
    );
  }
  for (const subjectId of subjectIds) {
    queries.push(buildSubjectIdQuery(TERM, { subjectId }));
  }
  for (const owner of owners) {
    for (const faculty of [ALL_OPTION, ...faculties.map((f) => f.FACULTY_ID)]) {
      queries.push(
        buildCategoryQuery(TERM, {
          faculty,
          subjectOwner: owner.TEACH_TABLE_SUBJECT_OWNER_ID,
        }),
      );
    }
  }
  return queries;
}

function search(params: Record<string, string>): string {
  return `?${new URLSearchParams(params).toString()}`;
}

const OWNER_SEARCH = {
  mode: 'by_subject_owner_id',
  selected_year: '2569',
  selected_semester: '1',
  search_all_faculty: 'true',
  selected_subject_owner_id: '32',
};

const CLASS_SEARCH = {
  mode: 'by_class',
  selected_year: '2569',
  selected_semester: '1',
  selected_faculty: '01',
  selected_department: '05',
  selected_curriculum: 'x',
  selected_class_year: '0',
  search_all_faculty: 'false',
  search_all_department: 'false',
  search_all_curriculum: 'true',
  search_all_class_year: 'true',
};

/** A query with every character of every key and value percent encoded. */
function percentEncodeAll(params: Record<string, string>): string {
  const encode = (text: string) =>
    text.replace(
      /./g,
      (char) => `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`,
    );
  return Object.entries(params)
    .map(([key, value]) => `${encode(key)}=${encode(value)}`)
    .join('&');
}

describe('parseTeachTableQuery', () => {
  it('accepts every query the search forms build over the captured lists', () => {
    const queries = builderQueries();
    expect(queries.length).toBeGreaterThan(500);
    for (const query of queries) {
      const params = teachTableParams(query);
      expect(parseTeachTableQuery(search(params), NOW)).toEqual({
        ok: true,
        params,
      });
    }
  });

  it('accepts the params live searches sent, as a plan stores them for replay', () => {
    for (const name of LIVE_REQUEST_REPORTS) {
      const { params } = liveReportSchema.parse(
        loadFixture(`regressions/${name}`),
      ).request;
      const query = sourceQueryToQuery(params);
      expect(query).not.toBeNull();
      if (query !== null) {
        expect(toSourceQuery(query).params).toEqual(params);
      }
      expect(parseTeachTableQuery(search(params), NOW)).toEqual({
        ok: true,
        params,
      });
    }
  });

  it('accepts every year the forms offer, and no later year', () => {
    for (const year of buddhistYears(2569)) {
      const result = parseTeachTableQuery(
        search({ ...OWNER_SEARCH, selected_year: year }),
        NOW,
      );
      expect(result.ok).toBe(true);
    }
    expect(
      parseTeachTableQuery(
        search({ ...OWNER_SEARCH, selected_year: '2571' }),
        NOW,
      ),
    ).toEqual({ ok: false, field: 'selected_year' });
    expect(
      parseTeachTableQuery(
        search({ ...OWNER_SEARCH, selected_year: '2559' }),
        NOW,
      ),
    ).toEqual({ ok: false, field: 'selected_year' });
  });

  it('turns the newest year at the earliest New Year of any zone', () => {
    const nextYear = search({ ...OWNER_SEARCH, selected_year: '2571' });
    // 31 December at 23:00 in UTC+14, still 2569 in every zone.
    const lastHour = Date.UTC(2026, 11, 31, 9);
    expect(parseTeachTableQuery(nextYear, lastHour).ok).toBe(false);
    // New Year in UTC+14, while Bangkok still reads 31 December.
    const firstNewYear = Date.UTC(2026, 11, 31, 10);
    expect(parseTeachTableQuery(nextYear, firstNewYear).ok).toBe(true);
    // 1 January 01:00 in UTC+9, whose form already offers 2571.
    const tokyoNewYear = Date.UTC(2026, 11, 31, 16);
    expect(parseTeachTableQuery(nextYear, tokyoNewYear).ok).toBe(true);
  });

  it('refuses each smuggling vector before any upstream address is built', () => {
    const owner = (value: string) =>
      `?mode=by_subject_owner_id&selected_year=2569&selected_semester=1` +
      `&search_all_faculty=true&selected_subject_owner_id=${value}`;
    const field = { ok: false, field: 'selected_subject_owner_id' };
    expect(
      parseTeachTableQuery(owner('32%26function%3Dget-reference'), NOW),
    ).toEqual(field);
    expect(parseTeachTableQuery(owner('32%23'), NOW)).toEqual(field);
    expect(parseTeachTableQuery(owner('3+2'), NOW)).toEqual(field);
    expect(parseTeachTableQuery(owner('32%00'), NOW)).toEqual(field);
    expect(parseTeachTableQuery(owner('3%202'), NOW)).toEqual(field);
    const query = { ok: false, field: 'query' };
    expect(parseTeachTableQuery(owner('32&selected_semester=2'), NOW)).toEqual(
      query,
    );
    expect(
      parseTeachTableQuery(owner('32&function=get-reference'), NOW),
    ).toEqual(query);
    expect(
      parseTeachTableQuery(owner('32&%66unction=get-reference'), NOW),
    ).toEqual(query);
  });

  it('refuses a prototype key, once or repeated, and a doubled question mark', () => {
    const base = search(OWNER_SEARCH);
    const query = { ok: false, field: 'query' };
    expect(parseTeachTableQuery(`${base}&__proto__=x`, NOW)).toEqual(query);
    expect(
      parseTeachTableQuery(`${base}&__proto__=x&__proto__=y`, NOW),
    ).toEqual(query);
    expect(parseTeachTableQuery(`${base}&constructor=x`, NOW)).toEqual(query);
    expect(parseTeachTableQuery(`?${base}`, NOW)).toEqual(query);
    expect(parseTeachTableQuery(base.slice(1), NOW).ok).toBe(true);
  });

  it('refuses a query over the cap that would decode to valid params', () => {
    const owner = percentEncodeAll(OWNER_SEARCH);
    expect(owner.length).toBeLessThanOrEqual(MAX_QUERY_LENGTH);
    expect(parseTeachTableQuery(owner, NOW)).toEqual({
      ok: true,
      params: OWNER_SEARCH,
    });
    expect(parseTeachTableQuery(search(CLASS_SEARCH), NOW).ok).toBe(true);
    const overlong = percentEncodeAll(CLASS_SEARCH);
    expect(overlong.length).toBeGreaterThan(MAX_QUERY_LENGTH);
    expect(parseTeachTableQuery(overlong, NOW)).toEqual({
      ok: false,
      field: 'query',
    });
  });

  it('refuses an empty value and a missing or unknown mode', () => {
    expect(
      parseTeachTableQuery(
        search({ ...OWNER_SEARCH, selected_subject_owner_id: '' }),
        NOW,
      ),
    ).toEqual({ ok: false, field: 'query' });
    expect(parseTeachTableQuery('', NOW)).toEqual({
      ok: false,
      field: 'mode',
    });
    expect(
      parseTeachTableQuery(search({ ...OWNER_SEARCH, mode: 'by_room' }), NOW),
    ).toEqual({ ok: false, field: 'mode' });
  });

  it('names a missing required key, and allows the optional faculty to be absent', () => {
    const withoutOwner: Record<string, string> = { ...OWNER_SEARCH };
    delete withoutOwner.selected_subject_owner_id;
    expect(parseTeachTableQuery(search(withoutOwner), NOW)).toEqual({
      ok: false,
      field: 'selected_subject_owner_id',
    });
    expect(
      parseTeachTableQuery(
        search({ ...OWNER_SEARCH, selected_faculty: '01' }),
        NOW,
      ).ok,
    ).toBe(true);
  });

  it('refuses a key that belongs to another mode', () => {
    expect(
      parseTeachTableQuery(
        search({ ...OWNER_SEARCH, selected_subject_id: '90641007' }),
        NOW,
      ),
    ).toEqual({ ok: false, field: 'query' });
  });
});

describe('proxy routes and answers', () => {
  it('names one path per reference list and one for the teach table', () => {
    const paths = REFERENCE_NAMES.map((name) => REFERENCE_PROXY_PATHS[name]);
    expect(paths).toEqual([
      '/api/ref/faculty',
      '/api/ref/department',
      '/api/ref/curriculum',
      '/api/ref/subject-owner',
      '/api/ref/current-term',
    ]);
    expect(TEACH_TABLE_PROXY_PATH).toBe('/api/teach-table');
    expect(`${CLIENT_HEADER}: ${CLIENT_ID}`).toBe('KCP-Client: web-1');
  });

  it('answers every try later case with a 429 and only a first failure with a 502', () => {
    const answers = Object.values(PROXY_ANSWERS);
    expect(answers.map((answer) => answer.status)).toEqual([
      400, 400, 403, 404, 405, 429, 429, 500, 502,
    ]);
    expect(PROXY_ANSWERS.busy).toEqual({ status: 429, error: 'busy' });
    expect(PROXY_ANSWERS.unavailableLater).toEqual({
      status: 429,
      error: 'unavailable',
    });
    expect(PROXY_ANSWERS.upstreamFailed).toEqual({
      status: 502,
      error: 'unavailable',
    });
    expect(new Set(answers.map((answer) => answer.error))).toEqual(
      new Set(PROXY_ERROR_CODES),
    );
  });
});

describe('teachTableModeKeys', () => {
  it('names the keys of each mode, the mode itself included', () => {
    expect([...teachTableModeKeys('by_subject_owner_id')].sort()).toEqual([
      'mode',
      'search_all_faculty',
      'selected_faculty',
      'selected_semester',
      'selected_subject_owner_id',
      'selected_year',
    ]);
    expect(teachTableModeKeys('by_subject_id').has('selected_subject_id')).toBe(
      true,
    );
    expect(teachTableModeKeys('by_class').has('selected_subject_id')).toBe(
      false,
    );
  });

  it('names no key for a name that is not a mode', () => {
    expect(teachTableModeKeys('function').size).toBe(0);
    expect(teachTableModeKeys('').size).toBe(0);
  });
});
