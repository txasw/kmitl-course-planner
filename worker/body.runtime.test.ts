// The capped body read in workerd, the Workers runtime, whose streams and native reads
// are the ones production uses. Every body is built in the test; nothing is fetched.

import { describe, expect, it, vi } from 'vitest';
import teachTable from '../tests/fixtures/teach-table.by_subject_id.capture.json?raw';
import { readCapped } from './body';

const encoder = new TextEncoder();

/** A response over chunks, recording whether it was cancelled or read natively. */
function respond(
  chunks: Uint8Array<ArrayBuffer>[],
  headers: Record<string, string>,
): {
  response: Response;
  cancelled: () => boolean;
  readNatively: () => boolean;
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
  const response = new Response(body, { headers });
  const native = vi.spyOn(response, 'arrayBuffer');
  return {
    response,
    cancelled: () => wasCancelled,
    readNatively: () => native.mock.calls.length > 0,
  };
}

describe('readCapped in workerd', () => {
  it('reads the 1.7 MB capture natively in 4 KB chunks', async () => {
    const bytes = encoder.encode(teachTable);
    const chunks = Array.from(
      { length: Math.ceil(bytes.length / 4096) },
      (_, i) => bytes.slice(i * 4096, (i + 1) * 4096),
    );
    const read = respond(chunks, { 'Content-Length': String(bytes.length) });
    expect((await readCapped(read.response, 8 * 1024 * 1024))?.length).toBe(
      bytes.length,
    );
    expect(read.readNatively()).toBe(true);
  });

  it('refuses a native read that comes out over the cap', async () => {
    const read = respond([new Uint8Array(12), new Uint8Array(12)], {
      'Content-Length': '8',
    });
    expect(await readCapped(read.response, 16)).toBeNull();
    expect(read.readNatively()).toBe(true);
  });

  it('refuses a declared length over the cap without reading', async () => {
    const read = respond([new Uint8Array(2)], { 'Content-Length': '17' });
    expect(await readCapped(read.response, 16)).toBeNull();
    expect(read.cancelled()).toBe(true);
    expect(read.readNatively()).toBe(false);
  });

  it('counts an encoded body and cancels it past the cap', async () => {
    const read = respond(
      Array.from({ length: 6 }, () => new Uint8Array(4)),
      { 'Content-Length': '8', 'Content-Encoding': 'gzip' },
    );
    expect(await readCapped(read.response, 16)).toBeNull();
    expect(read.cancelled()).toBe(true);
    expect(read.readNatively()).toBe(false);
  });
});
