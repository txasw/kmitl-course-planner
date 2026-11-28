import { describe, expect, it } from 'vitest';
import {
  REFERENCE_NAMES,
  REFERENCE_UPSTREAMS,
  TEACH_TABLE_FUNCTION,
  teachTableUpstreamParams,
  teachTableUpstreamUrl,
} from './upstream';

// The committed literals every upstream address must keep byte for byte, so a change
// to a builder can never move a request the extension or the proxy sends.
const REFERENCE_LITERALS = {
  faculty: 'https://api.reg.kmitl.ac.th/faculty/?function=get-faculty',
  department:
    'https://api.reg.kmitl.ac.th/department/?function=get-registrar-department',
  curriculum:
    'https://api.reg.kmitl.ac.th/curriculum/?function=get-curriculum&LEVEL_ID=1',
  subjectOwner:
    'https://api.reg.kmitl.ac.th/reference/?function=get-reference' +
    '&table=TEACH_TABLE_SUBJECT_OWNER' +
    '&select[]=TEACH_TABLE_SUBJECT_OWNER_ID' +
    '&select[]=TEACH_TABLE_SUBJECT_OWNER_NAME_MAIN_PAGE_TH' +
    '&select[]=TEACH_TABLE_SUBJECT_OWNER_NAME_MAIN_PAGE_EN' +
    '&where[]=%7B%22TEACH_TABLE_SUBJECT_TYPE_ID%22%3A%221%22%2C%22TEACH_TABLE_SUBJECT_OWNER_MAIN_PAGE%22%3A%221%22%7D' +
    '&order[]=%7B%22TEACH_TABLE_SUBJECT_OWNER_NAME_MAIN_PAGE_TH%22%3A%22ASC%22%7D',
  currentTerm:
    'https://regis.reg.kmitl.ac.th/api/?function=get-year-semester-now&level_id=1',
} as const;

const OWNER_PARAMS = {
  mode: 'by_subject_owner_id',
  selected_year: '2569',
  selected_semester: '1',
  selected_faculty: '01',
  search_all_faculty: 'false',
  selected_subject_owner_id: '32',
};

describe('reference upstreams', () => {
  it('keeps every reference address equal to its committed literal', () => {
    for (const name of REFERENCE_NAMES) {
      expect(REFERENCE_UPSTREAMS[name].url).toBe(REFERENCE_LITERALS[name]);
    }
  });

  it('freezes the table and every entry', () => {
    expect(Object.isFrozen(REFERENCE_UPSTREAMS)).toBe(true);
    for (const name of REFERENCE_NAMES) {
      expect(Object.isFrozen(REFERENCE_UPSTREAMS[name])).toBe(true);
    }
  });

  it('names exactly the read functions the addresses call', () => {
    expect(
      REFERENCE_NAMES.map((name) => REFERENCE_UPSTREAMS[name].functionName),
    ).toEqual([
      'get-faculty',
      'get-registrar-department',
      'get-curriculum',
      'get-reference',
      'get-year-semester-now',
    ]);
    for (const name of REFERENCE_NAMES) {
      const { functionName, url } = REFERENCE_UPSTREAMS[name];
      expect(new URL(url).searchParams.getAll('function')).toEqual([
        functionName,
      ]);
    }
  });
});

describe('teachTableUpstreamUrl', () => {
  it('builds the teach table address with the params in the order given', () => {
    expect(teachTableUpstreamUrl(OWNER_PARAMS)).toBe(
      'https://regis.reg.kmitl.ac.th/api/?function=get-teach-table-show' +
        '&mode=by_subject_owner_id&selected_year=2569&selected_semester=1' +
        '&selected_faculty=01&search_all_faculty=false&selected_subject_owner_id=32',
    );
  });

  it('percent encodes a value so it cannot add a parameter', () => {
    const url = new URL(
      teachTableUpstreamUrl({
        selected_subject_owner_id: '32&function=get-reference#x',
      }),
    );
    expect(url.searchParams.getAll('function')).toEqual([TEACH_TABLE_FUNCTION]);
    expect(url.hash).toBe('');
    expect(url.searchParams.get('selected_subject_owner_id')).toBe(
      '32&function=get-reference#x',
    );
  });

  it('never lets a key named function replace the teach table function', () => {
    const address = teachTableUpstreamUrl({
      ...OWNER_PARAMS,
      function: 'regis-pre-regis',
    });
    expect(new URL(address).searchParams.getAll('function')).toEqual([
      TEACH_TABLE_FUNCTION,
    ]);
    expect(address).toBe(teachTableUpstreamUrl(OWNER_PARAMS));
  });
});

describe('teachTableUpstreamParams', () => {
  it('returns the params of a teach table address without its function', () => {
    const params = teachTableUpstreamParams(
      teachTableUpstreamUrl(OWNER_PARAMS),
    );
    expect(params === null ? null : Object.fromEntries(params)).toEqual(
      OWNER_PARAMS,
    );
  });

  it('refuses any address that is not the teach table endpoint', () => {
    const refused = [
      'not a url',
      ...REFERENCE_NAMES.map((name) => REFERENCE_UPSTREAMS[name].url),
      'https://api.reg.kmitl.ac.th/api/?function=get-teach-table-show',
      'http://regis.reg.kmitl.ac.th/api/?function=get-teach-table-show',
      'https://regis.reg.kmitl.ac.th/api?function=get-teach-table-show',
      'https://regis.reg.kmitl.ac.th/api/x?function=get-teach-table-show',
      'https://regis.reg.kmitl.ac.th/api/?mode=by_class',
      'https://regis.reg.kmitl.ac.th/api/?function=get-teach-table-show#x',
      'https://regis.reg.kmitl.ac.th/api/?function=get-teach-table-show&function=get-reference',
      'https://regis.reg.kmitl.ac.th/api/?function=get-reference',
    ];
    for (const address of refused) {
      expect(teachTableUpstreamParams(address)).toBeNull();
    }
  });
});
