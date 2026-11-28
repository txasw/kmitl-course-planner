import { describe, expect, it } from 'vitest';
import curriculum from '../tests/fixtures/curriculum.level1.capture.json?raw';
import department from '../tests/fixtures/department.capture.json?raw';
import faculty from '../tests/fixtures/faculty.capture.json?raw';
import subjectOwner from '../tests/fixtures/subject-owner.capture.json?raw';
import teachTable from '../tests/fixtures/teach-table.by_subject_id.capture.json?raw';
import currentTerm from '../tests/fixtures/year-semester-now.capture.json?raw';
import { looksLikeJsonArray, passesCheck, readCapped } from './body';
import { routeFor, type Route } from './routes';

const encoder = new TextEncoder();

function requireRoute(path: string): Route {
  const route = routeFor(path);
  if (route === undefined) throw new Error(`no route for ${path}`);
  return route;
}

/** A body streamed in chunks, recording whether the reader cancelled it. */
function chunkedBody(chunks: Uint8Array<ArrayBuffer>[]): {
  body: ReadableStream<Uint8Array<ArrayBuffer>>;
  cancelled: () => boolean;
} {
  let index = 0;
  let wasCancelled = false;
  const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      const chunk = chunks[index];
      index += 1;
      if (chunk === undefined) controller.close();
      else controller.enqueue(chunk);
    },
    cancel() {
      wasCancelled = true;
    },
  });
  return { body, cancelled: () => wasCancelled };
}

describe('readCapped', () => {
  it('reads a body under the cap whole', async () => {
    const bytes = await readCapped(new Response('[1,2]'), 16);
    expect(bytes === null ? null : new TextDecoder().decode(bytes)).toBe(
      '[1,2]',
    );
  });

  it('refuses a declared length over the cap before reading', async () => {
    const stream = chunkedBody([encoder.encode('[]')]);
    const response = new Response(stream.body, {
      headers: { 'Content-Length': '17' },
    });
    expect(await readCapped(response, 16)).toBeNull();
    expect(stream.cancelled()).toBe(true);
  });

  it('cancels a stream as soon as it passes the cap', async () => {
    const mib = new Uint8Array(1024 * 1024).fill(0x20);
    const stream = chunkedBody(Array.from({ length: 12 }, () => mib));
    expect(
      await readCapped(new Response(stream.body), 8 * 1024 * 1024),
    ).toBeNull();
    expect(stream.cancelled()).toBe(true);
  });

  it('reads a body of exactly the cap', async () => {
    const stream = chunkedBody([new Uint8Array(8), new Uint8Array(8)]);
    expect((await readCapped(new Response(stream.body), 16))?.length).toBe(16);
  });

  it('reads an empty body as no bytes', async () => {
    expect((await readCapped(new Response(null), 16))?.length).toBe(0);
  });
});

describe('the teach table byte check', () => {
  const route = requireRoute('/api/teach-table');

  it('passes the 1.7 MB capture as served', () => {
    const bytes = encoder.encode(teachTable);
    expect(bytes.length).toBeGreaterThan(1_600_000);
    expect(passesCheck(route, bytes)).toBe(true);
  });

  it('passes an array after a byte order mark and whitespace', () => {
    const bytes = new Uint8Array([
      0xef,
      0xbb,
      0xbf,
      ...encoder.encode(' \r\n\t[{"a":1}]\n '),
    ]);
    expect(looksLikeJsonArray(bytes)).toBe(true);
  });

  it.each([
    ['an empty body', ''],
    ['whitespace alone', ' \n '],
    ['an opening bracket alone', '['],
    ['an object', '{"message":"x"}'],
    ['an HTML page', '<!doctype html><p>[]</p>'],
    ['a cut off array', '[{"a":1},'],
    ['text after the array', '[1] x'],
  ])('refuses %s', (_name, text) => {
    expect(looksLikeJsonArray(encoder.encode(text))).toBe(false);
  });
});

describe('the reference check', () => {
  it.each([
    ['/api/ref/faculty', faculty],
    ['/api/ref/department', department],
    ['/api/ref/curriculum', curriculum],
    ['/api/ref/subject-owner', subjectOwner],
    ['/api/ref/current-term', currentTerm],
  ])('passes the %s capture', (path, text) => {
    expect(passesCheck(requireRoute(path), encoder.encode(text))).toBe(true);
  });

  const rows: unknown = JSON.parse(faculty);
  const first: unknown = Array.isArray(rows) ? rows[0] : undefined;
  if (typeof first !== 'object' || first === null) {
    throw new Error('the faculty capture has no first row');
  }
  const withoutId = Object.fromEntries(
    Object.entries(first).filter(([key]) => key !== 'FACULTY_ID'),
  );

  it.each([
    ['a dropped faculty id', [withoutId]],
    ['a field of the wrong type', [{ ...first, FACULTY_ID: 1 }]],
    ['an object instead of an array', first],
  ])('refuses a faculty list with %s', (_name, value) => {
    const route = requireRoute('/api/ref/faculty');
    expect(passesCheck(route, encoder.encode(JSON.stringify(value)))).toBe(
      false,
    );
  });

  it('refuses an empty body and a body that is not JSON', () => {
    const route = requireRoute('/api/ref/curriculum');
    expect(passesCheck(route, new Uint8Array(0))).toBe(false);
    expect(passesCheck(route, encoder.encode('<html></html>'))).toBe(false);
  });
});
