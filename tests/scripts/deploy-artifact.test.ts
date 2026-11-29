import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { deployArtifactProblems } from '../../scripts/deploy/artifact.mjs';
import { DEBUG_CANARY } from '../../scripts/shipped-text.mjs';
import { WRITE_NAMES } from '../../scripts/write-names.mjs';

// The deploy check of ADR-0080 over staging folders written here: the shape the build job
// stages passes, and every extra, missing, or tainted file fails it with a line naming it.

const SHAPE: Readonly<Record<string, string>> = {
  'app/index.html': '<!doctype html><title>KCP Beta</title>',
  'app/en/index.html': '<!doctype html><title>KCP Beta</title>',
  'app/assets/index-Bcid0533.js': 'export {};',
  'app/assets/index-xLJDikg5.css': ':root{}',
  'worker/index.js': 'export default {};',
  'worker/README.md': 'This folder contains the built output assets.',
};

const roots: string[] = [];

function stage(files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'kcp-deploy-'));
  roots.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

function without(path: string): Record<string, string> {
  return Object.fromEntries(
    Object.entries(SHAPE).filter(([name]) => name !== path),
  );
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('the deploy artifact check', () => {
  it('passes the app pages, one script, one stylesheet, and the bundle', () => {
    expect(deployArtifactProblems(stage(SHAPE))).toEqual([]);
  });

  it.each([
    'worker/index.js.map',
    'worker/extra.js',
    'app/assets/font.woff2',
    'app/other.html',
    'wrangler.jsonc',
    'index.html',
  ])('refuses the unexpected file %s', (path) => {
    expect(
      deployArtifactProblems(stage({ ...SHAPE, [path]: 'x' })).some((line) =>
        line.startsWith(path),
      ),
    ).toBe(true);
  });

  it('refuses a second script, which a lazy chunk would be', () => {
    const files = { ...SHAPE, 'app/assets/chunk-2.js': 'export {};' };
    expect(deployArtifactProblems(stage(files))).toEqual([
      'app/assets holds 2 .js files, not exactly one',
    ]);
  });

  it('refuses an unexpected folder even when it is empty', () => {
    const root = stage(SHAPE);
    mkdirSync(join(root, 'worker', 'nested'));
    expect(deployArtifactProblems(root)).toEqual([
      'worker/nested/ is not expected',
    ]);
  });

  it.each(Object.keys(SHAPE))('refuses a staging without %s', (path) => {
    expect(deployArtifactProblems(stage(without(path)))).not.toEqual([]);
  });

  it('refuses a file that holds the debug canary', () => {
    const files = { ...SHAPE, 'worker/index.js': `// ${DEBUG_CANARY}` };
    expect(deployArtifactProblems(stage(files))).toEqual([
      'worker/index.js holds the debug canary',
    ]);
  });

  it.each(WRITE_NAMES)('refuses a file that names %s', (name) => {
    const files = { ...SHAPE, 'app/en/index.html': name };
    expect(deployArtifactProblems(stage(files))).toEqual([
      `app/en/index.html names the registration write ${name}`,
    ]);
  });
});
