import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

// The token and rule suites read the shared base sheet, so they stay green even if
// the extension entry stops importing it. This reads the entry itself and asserts
// it still pulls in the base sheet after Tailwind and keeps the scan exclusions
// that hold the tests and the web app folders out of the shipped sheet. The path
// resolves from the project root because the jsdom test environment does not
// expose a file scheme import.meta.url.
const entry = readFileSync(
  resolve(process.cwd(), 'src/entrypoints/regis.content/style.css'),
  'utf8',
);

const TAILWIND_IMPORT = "@import 'tailwindcss' source('../../');";
const BASE_IMPORT = "@import '../../styles/kcp-base.css';";

describe('extension entry sheet', () => {
  it('imports Tailwind with the src scan and then the shared base sheet', () => {
    const tailwindAt = entry.indexOf(TAILWIND_IMPORT);
    const baseAt = entry.indexOf(BASE_IMPORT);
    expect(tailwindAt).toBeGreaterThanOrEqual(0);
    expect(baseAt).toBeGreaterThan(tailwindAt);
  });

  it.each([
    "@source not '../../**/*.test.{ts,tsx}';",
    "@source not '../../web';",
    "@source not '../../features/web';",
  ])('keeps the scan exclusion %s', (line) => {
    expect(entry).toContain(line);
  });
});
