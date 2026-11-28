import { describe, expect, it } from 'vitest';
import {
  checkWebGraph,
  type WebGraph,
} from '../../scripts/web/guardPlugin.mjs';
import { WRITE_NAMES } from '../../scripts/write-names.mjs';

// The web build guard of ADR-0080 over fixture graphs: a graph the app may ship passes,
// and each forbidden case fails it with a reason naming what went wrong. Windows paths
// are used for the root, since the bundler hands the plugin native ids there.

const ROOT = 'C:\\work\\kcp';
const AT = 'C:/work/kcp';
const PNPM = `${AT}/node_modules/.pnpm`;

// The folders the web app must never load (ADR-0080), written out here rather than read
// from the guard, so a folder dropped from the guard's own list fails this test.
const FORBIDDEN_FOLDERS = [
  'src/features/regis/',
  'src/lib/regis/',
  'src/features/diagnostics/',
  'src/lib/contract/',
  'src/lib/api/debug/',
  'src/entrypoints/',
];

function graph(overrides: Partial<WebGraph> = {}): WebGraph {
  return {
    root: ROOT,
    modules: [
      { id: `${AT}/src/web/main.tsx`, code: null, dynamicImports: [] },
      {
        id: `${AT}/src/features/shell/PanelFrame.tsx`,
        code: 'export function PanelFrame() { return null; }',
        dynamicImports: [],
      },
      { id: `${AT}/src/web/style.css?direct`, code: null, dynamicImports: [] },
      {
        id: `${PNPM}/react@19.3.1/node_modules/react/index.js`,
        code: null,
        dynamicImports: [],
      },
      { id: '\0vite/preload-helper.js', code: null, dynamicImports: [] },
    ],
    chunks: ['assets/index-abc123.js'],
    files: [
      { fileName: 'assets/index-abc123.js', text: 'console.log(1)' },
      { fileName: 'assets/index-def456.css', text: '#kcp-app{}' },
      { fileName: 'index.html', text: '<html lang="th"></html>' },
    ],
    ...overrides,
  };
}

function withModule(
  id: string,
  dynamicImports: string[] = [],
  code: string | null = null,
): WebGraph {
  const base = graph();
  return graph({ modules: [...base.modules, { id, code, dynamicImports }] });
}

function withFile(text: string): WebGraph {
  const base = graph();
  return graph({
    files: [...base.files, { fileName: 'assets/extra.css', text }],
  });
}

describe('the web build guard', () => {
  it('passes the graph the web app ships', () => {
    expect(checkWebGraph(graph())).toEqual([]);
  });

  it.each(FORBIDDEN_FOLDERS)('fails a module under %s', (folder) => {
    const problems = checkWebGraph(withModule(`${AT}/${folder}module.ts`));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(folder);
  });

  it('reads a Windows id with backslashes and a query against the root', () => {
    const problems = checkWebGraph(
      withModule(`${ROOT}\\src\\features\\regis\\RegisHelper.tsx?used`),
    );
    expect(problems).toEqual([
      'src/features/regis/RegisHelper.tsx is under src/features/regis/, which the web app never loads',
    ]);
  });

  it.each([
    `${PNPM}/wxt@0.21.5/node_modules/wxt/dist/browser.mjs`,
    `${PNPM}/@wxt-dev+browser@0.2.9/node_modules/@wxt-dev/browser/src/index.mjs`,
    'wxt/browser',
    '#imports',
  ])('fails the extension framework module %s', (id) => {
    expect(checkWebGraph(withModule(id))).toHaveLength(1);
  });

  it('passes a package whose name only starts like the framework', () => {
    const id = `${PNPM}/wxt-extra@1.0.0/node_modules/wxt-extra/index.js`;
    expect(checkWebGraph(withModule(id))).toEqual([]);
  });

  it('passes a file outside the project that is not a package', () => {
    expect(
      checkWebGraph(withModule('D:/elsewhere/src/lib/regis/x.ts')),
    ).toEqual([]);
  });

  it('fails a dynamic import anywhere in the graph', () => {
    const problems = checkWebGraph(
      withModule(`${AT}/src/lib/api/gateway.ts`, [
        `${AT}/src/lib/utils/slug.ts`,
      ]),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('dynamically');
  });

  it('fails a second script and a build with none', () => {
    expect(
      checkWebGraph(graph({ chunks: ['assets/a.js', 'assets/b.js'] })),
    ).toEqual([
      'the build emits 2 scripts (assets/a.js, assets/b.js), not exactly one',
    ]);
    expect(checkWebGraph(graph({ chunks: [] }))).toHaveLength(1);
  });

  it('fails a debug module outside the forbidden folders by its canary', () => {
    const id = `${AT}/src/features/shell/Probe.tsx`;
    expect(
      checkWebGraph(
        withModule(id, [], 'throw new Error("probe (kcp-debug-canary)");'),
      ),
    ).toEqual([
      `${id} holds the debug canary, so it is a debug module the web app never loads`,
    ]);
  });

  it('fails an emitted file that holds the debug canary', () => {
    expect(checkWebGraph(withFile('a{content:"kcp-debug-canary"}'))).toEqual([
      'assets/extra.css holds the debug canary',
    ]);
  });

  it.each(WRITE_NAMES)('fails an emitted file that names %s', (name) => {
    expect(checkWebGraph(withFile(`x="${name}"`))).toEqual([
      `assets/extra.css names the registration write ${name}`,
    ]);
  });
});
