import { describe, expect, it, vi } from 'vitest';
import type { GatewayEnv } from '@/lib/api/types';
import type { TeachTableQuery } from '@/lib/messaging/protocol';
import { loadFixture } from '../../tests/support/fixtures';
import { createMemoryStorage } from '../../tests/support/memoryStorage';
import { createWebSend } from './webSend';

// The web send runs the shared router and core handlers in the page over a gateway
// whose fetch goes to the same origin proxy. The page fetch here is a fake, so nothing
// reaches a network.

const ownerQuery: TeachTableQuery = {
  mode: 'by_subject_owner_id',
  selected_year: '2569',
  selected_semester: '1',
  selected_faculty: '01',
  search_all_faculty: false,
  selected_subject_owner_id: '32',
};

function setup(body: unknown) {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify(body))),
    );
  const env: GatewayEnv = {
    fetch,
    now: () => Date.UTC(2026, 10, 29),
    random: () => 0.5,
    sleep: () => Promise.resolve(),
  };
  const send = createWebSend({ adapter: createMemoryStorage(), env });
  return { fetch, send };
}

function requestOf(call: Parameters<typeof globalThis.fetch> | undefined) {
  const [path, init] = call ?? [];
  return { path, headers: new Headers(init?.headers) };
}

describe('createWebSend', () => {
  it('answers a reference list through its proxy path with the client header', async () => {
    const faculties = loadFixture('faculty.capture.json');
    const { fetch, send } = setup(faculties);
    const reply = await send({ type: 'ref/faculty' });
    expect(reply).toEqual({ ok: true, value: faculties });
    expect(fetch).toHaveBeenCalledTimes(1);
    const { path, headers } = requestOf(fetch.mock.calls[0]);
    expect(path).toBe('/api/ref/faculty');
    expect(headers.get('KCP-Client')).toBe('web-1');
  });

  it('sends a search to the teach table proxy path with its parameters', async () => {
    const { fetch, send } = setup(
      loadFixture('teach-table.by_subject_owner_id-32.capture.json'),
    );
    const reply = await send({ type: 'teachTable/query', query: ownerQuery });
    expect(reply.ok).toBe(true);
    const { path } = requestOf(fetch.mock.calls[0]);
    expect(typeof path).toBe('string');
    expect(path).toMatch(/^\/api\/teach-table\?/);
    expect(path).toContain('selected_subject_owner_id=32');
  });

  it('answers a message the core protocol does not carry as a validation error', async () => {
    const { fetch, send } = setup([]);
    // The typed send refuses this message at compile time, so the test widens it to
    // reach the router's own check, as a stray message from page code would.
    const transportOnly = send as (message: unknown) => Promise<unknown>;
    const reply = await transportOnly({ type: 'regis/hostBuild' });
    expect(reply).toMatchObject({
      ok: false,
      error: { kind: 'validation' },
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
