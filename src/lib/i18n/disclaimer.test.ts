import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from './en.json';
import th from './th.json';

// The web app's non affiliation line is the privacy policy's sentence word for word in
// English, so the two cannot fork (ADR-0080). PRIVACY.md has no Thai version, so the Thai
// line is pinned to the Thai page description, which the build writes from the template.

function read(file: string): string {
  return readFileSync(resolve(process.cwd(), file), 'utf8');
}

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** The policy paragraph that states the project's independence, whitespace collapsed. */
function policyParagraph(): string | undefined {
  return read('docs/PRIVACY.md')
    .split(/\n\s*\n/)
    .map(collapse)
    .find((paragraph) =>
      paragraph.includes('is an independent student project'),
    );
}

describe('the web disclaimer', () => {
  it('reads the privacy policy paragraph word for word in English', () => {
    expect(policyParagraph()).toBe(en['web.disclaimer']);
  });

  it('describes the Thai app page with the Thai line', () => {
    const page = read('src/web/index.html');
    expect(collapse(page)).toContain(
      `name="description" content="${th['web.disclaimer']}"`,
    );
  });
});
