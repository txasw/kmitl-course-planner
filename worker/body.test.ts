import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

/** The lengths the fixed length stand in was built with, one per native read. */
let fixedLengths: number[] = [];

/**
 * A stand in for the runtime's fixed length stream, which Node does not have. Its
 * refusal of a body of any other length is tested in workerd itself; here it records
 * which bodies take the native read.
 */
class FixedLengthStandIn extends TransformStream<Uint8Array, Uint8Array> {
  constructor(expectedLength: number) {
    super();
    fixedLengths.push(expectedLength);
  }
}

beforeEach(() => {
  fixedLengths = [];
  vi.stubGlobal('FixedLengthStream', FixedLengthStandIn);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A response over a chunked body, recording whether it was read natively. */
function respond(
  chunks: Uint8Array<ArrayBuffer>[],
  headers: Record<string, string> = {},
): {
  response: Response;
  cancelled: () => boolean;
  readNatively: () => boolean;
} {
  const stream = chunkedBody(chunks);
  return {
    response: new Response(stream.body, { headers }),
    cancelled: stream.cancelled,
    readNatively: () => fixedLengths.length > 0,
  };
}

function text(bytes: Uint8Array | null): string | null {
  return bytes === null ? null : new TextDecoder().decode(bytes);
}

describe('readCapped', () => {
  it('reads a body under the cap whole', async () => {
    expect(text(await readCapped(new Response('[1,2]'), 16))).toBe('[1,2]');
  });

  it('refuses a declared length over the cap without reading', async () => {
    const read = respond([encoder.encode('[]')], { 'Content-Length': '17' });
    expect(await readCapped(read.response, 16)).toBeNull();
    expect(read.cancelled()).toBe(true);
    expect(read.readNatively()).toBe(false);
  });

  it('refuses a declared length of more digits than a number holds', async () => {
    const read = respond([encoder.encode('[]')], {
      'Content-Length': '9'.repeat(400),
    });
    expect(await readCapped(read.response, 16)).toBeNull();
    expect(read.cancelled()).toBe(true);
  });

  it('reads a plain body of declared length natively', async () => {
    const read = respond([encoder.encode('[1,'), encoder.encode('2]')], {
      'Content-Length': '5',
    });
    expect(text(await readCapped(read.response, 16))).toBe('[1,2]');
    expect(read.readNatively()).toBe(true);
  });

  it.each(['identity', 'Identity'])(
    'reads natively under the encoding %j',
    async (encoding) => {
      const read = respond([encoder.encode('[]')], {
        'Content-Length': '2',
        'Content-Encoding': encoding,
      });
      expect(text(await readCapped(read.response, 16))).toBe('[]');
      expect(read.readNatively()).toBe(true);
    },
  );

  it('reads a plain body through a fixed length of its declared length', async () => {
    const read = respond([new Uint8Array(6), new Uint8Array(6)], {
      'Content-Length': '12',
    });
    expect((await readCapped(read.response, 16))?.length).toBe(12);
    expect(fixedLengths).toEqual([12]);
  });

  it('reads a plain body of exactly the cap natively', async () => {
    const read = respond([new Uint8Array(8), new Uint8Array(8)], {
      'Content-Length': '16',
    });
    expect((await readCapped(read.response, 16))?.length).toBe(16);
    expect(read.readNatively()).toBe(true);
  });

  it.each(['gzip', 'br', 'deflate', 'gzip, identity', ''])(
    'counts a body under the encoding %j and cancels it past the cap',
    async (encoding) => {
      const read = respond(
        Array.from({ length: 6 }, () => new Uint8Array(4)),
        { 'Content-Length': '8', 'Content-Encoding': encoding },
      );
      expect(await readCapped(read.response, 16)).toBeNull();
      expect(read.cancelled()).toBe(true);
      expect(read.readNatively()).toBe(false);
    },
  );

  it('counts an encoded body within the cap whole', async () => {
    const read = respond([encoder.encode('[1,'), encoder.encode('2]')], {
      'Content-Length': '3',
      'Content-Encoding': 'gzip',
    });
    expect(text(await readCapped(read.response, 16))).toBe('[1,2]');
    expect(read.readNatively()).toBe(false);
  });

  it.each(['', '-1', '+5', '5, 5', '1e3', '0x10', '5.0', 'abc'])(
    'counts a body whose declared length %j is not a plain count',
    async (length) => {
      const read = respond([encoder.encode('[1,'), encoder.encode('2]')], {
        'Content-Length': length,
      });
      expect(text(await readCapped(read.response, 16))).toBe('[1,2]');
      expect(read.readNatively()).toBe(false);
    },
  );

  it('cancels a stream with no declared length as soon as it passes the cap', async () => {
    const mib = new Uint8Array(1024 * 1024).fill(0x20);
    const read = respond(Array.from({ length: 12 }, () => mib));
    expect(await readCapped(read.response, 8 * 1024 * 1024)).toBeNull();
    expect(read.cancelled()).toBe(true);
    expect(read.readNatively()).toBe(false);
  });

  it('counts a body of exactly the cap with no declared length', async () => {
    const read = respond([new Uint8Array(8), new Uint8Array(8)]);
    expect((await readCapped(read.response, 16))?.length).toBe(16);
  });

  it('reads an empty body as no bytes', async () => {
    expect((await readCapped(new Response(null), 16))?.length).toBe(0);
    const declared = new Response(null, { headers: { 'Content-Length': '0' } });
    expect((await readCapped(declared, 16))?.length).toBe(0);
    const empty = respond([], { 'Content-Length': '0' });
    expect((await readCapped(empty.response, 16))?.length).toBe(0);
  });

  it('reads the 1.7 MB capture natively under the teach table cap', async () => {
    const bytes = encoder.encode(teachTable);
    const read = respond([bytes], { 'Content-Length': String(bytes.length) });
    expect(
      (
        await readCapped(
          read.response,
          requireRoute('/api/teach-table').capBytes,
        )
      )?.length,
    ).toBe(bytes.length);
    expect(read.readNatively()).toBe(true);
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
