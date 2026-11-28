import { describe, expect, it } from 'vitest';
import classYearEmpty from '../tests/fixtures/regressions/teach-table.class-year-empty.error.json?raw';
import subjectIdLength from '../tests/fixtures/regressions/teach-table.subject-id-length.error.json?raw';
import { teachTableModeKeys } from '../src/lib/api/proxyContract';
import {
  badRequest,
  methodNotAllowed,
  unavailable,
  upstreamRejected,
} from './errors';

const encoder = new TextEncoder();

async function bodyOf(response: Response | null): Promise<unknown> {
  if (response === null) throw new Error('no answer');
  return response.json();
}

describe('the error answers', () => {
  it('names a refused field with the fixed text invalid', async () => {
    const response = badRequest('selected_year');
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'bad_request',
      message: { selected_year: ['invalid'] },
    });
  });

  it('sends Allow on a refused method and Retry-After on a wait', async () => {
    expect(methodNotAllowed().headers.get('Allow')).toBe('GET');
    const wait = unavailable(15);
    expect(wait.status).toBe(429);
    expect(wait.headers.get('Retry-After')).toBe('15');
    expect(await wait.json()).toEqual({ error: 'unavailable' });
  });
});

describe('upstreamRejected', () => {
  const subjectKeys = teachTableModeKeys('by_subject_id');
  const classKeys = teachTableModeKeys('by_class');

  it('passes on the subject id length message', async () => {
    const response = upstreamRejected(
      encoder.encode(subjectIdLength),
      subjectKeys,
    );
    expect(response?.status).toBe(400);
    expect(await bodyOf(response)).toEqual({
      error: 'upstream_rejected',
      message: { selected_subject_id: ['length is not equal 8'] },
    });
  });

  it('reads a bare field error body as well', async () => {
    expect(
      await bodyOf(upstreamRejected(encoder.encode(classYearEmpty), classKeys)),
    ).toEqual({
      error: 'upstream_rejected',
      message: { selected_class_year: ['not integer'] },
    });
  });

  it('drops a field the mode does not take and masks an unknown message', async () => {
    const body = JSON.stringify({
      message: {
        selected_subject_id: ['<script>x</script>', 'not integer'],
        injected_field: ['length is not equal 8'],
      },
    });
    expect(
      await bodyOf(upstreamRejected(encoder.encode(body), subjectKeys)),
    ).toEqual({
      error: 'upstream_rejected',
      message: { selected_subject_id: ['rejected', 'not integer'] },
    });
  });

  it.each([
    ['no field the mode takes', '{"message":{"other":["not integer"]}}'],
    ['a message that is text', '{"message":"Bad Request","code":400}'],
    ['a body that is not JSON', '<html>Bad Request</html>'],
    ['an empty body', ''],
  ])('gives no answer for %s', (_name, text) => {
    expect(upstreamRejected(encoder.encode(text), subjectKeys)).toBeNull();
  });
});
