// The capped body read in workerd, the Workers runtime, whose streams and native reads
// are the ones production uses, its fixed length stream among them. Every body is built
// in the test; nothing is fetched.

import { describe, expect, it, vi } from 'vitest';
import teachTable from '../tests/fixtures/teach-table.by_subject_id.capture.json?raw';
import { readCapped } from './body';

const encoder = new TextEncoder();

/** A response over chunks, recording how many were pulled and whether it was cancelled. */
function respond(
  chunks: Uint8Array<ArrayBuffer>[],
  headers: Record<string, string>,
): { response: Response; pulled: () => number; cancelled: () => boolean } {
  return respondFrom((index) => chunks[index], headers);
}

/** A response over a chunk source, which ends when the source gives no chunk. */
function respondFrom(
  chunkAt: (index: number) => Uint8Array<ArrayBuffer> | undefined,
  headers: Record<string, string>,
): { response: Response; pulled: () => number; cancelled: () => boolean } {
  let index = 0;
  let wasCancelled = false;
  const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      const chunk = chunkAt(index);
      index += 1;
      if (chunk === undefined) controller.close();
      else controller.enqueue(chunk);
    },
    cancel() {
      wasCancelled = true;
    },
  });
  return {
    response: new Response(body, { headers }),
    pulled: () => index,
    cancelled: () => wasCancelled,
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
  });

  it('stops an endless plain body soon after its declared length', async () => {
    const read = respondFrom(() => new Uint8Array(4), {
      'Content-Length': '8',
    });
    await expect(readCapped(read.response, 16)).rejects.toThrow();
    await vi.waitFor(() => {
      expect(read.cancelled()).toBe(true);
    });
    expect(read.pulled()).toBeLessThan(8);
  });

  it('refuses a plain body longer than declared but within the cap', async () => {
    const read = respond([new Uint8Array(6), new Uint8Array(6)], {
      'Content-Length': '4',
    });
    await expect(readCapped(read.response, 16)).rejects.toThrow();
  });

  it('refuses a plain body shorter than declared', async () => {
    const read = respond([new Uint8Array(4)], { 'Content-Length': '8' });
    await expect(readCapped(read.response, 16)).rejects.toThrow();
  });

  it('refuses a declared length over the cap without reading', async () => {
    const read = respond([new Uint8Array(2)], { 'Content-Length': '17' });
    expect(await readCapped(read.response, 16)).toBeNull();
    expect(read.cancelled()).toBe(true);
  });

  // The fixed length read would reject this body; a null shows it was counted instead.
  it('counts an encoded body and cancels it past the cap', async () => {
    const read = respond(
      Array.from({ length: 6 }, () => new Uint8Array(4)),
      { 'Content-Length': '8', 'Content-Encoding': 'gzip' },
    );
    expect(await readCapped(read.response, 16)).toBeNull();
    expect(read.cancelled()).toBe(true);
  });
});
