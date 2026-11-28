import { describe, expect, it, vi } from 'vitest';
import { ESLint, Linter } from 'eslint';
import { resolve } from 'node:path';
import tseslint from 'typescript-eslint';
import { kcpPlugin } from '../../scripts/lint/webImportRule.mjs';

// The guards of ADR-0075 live in the lint config, so this test asserts they apply where
// they must and fires them on small sources. The rule settings are read from the
// config the repository lints with, then run on plain JavaScript, which needs no type
// information, so the test proves the configured rules rather than a copy of them.

const GUARDED = [
  'no-restricted-globals',
  'no-restricted-properties',
  'no-restricted-imports',
] as const;
const SYNTAX = 'no-restricted-syntax';

const eslint = new ESLint();

// Resolving the repository config loads every plugin, which takes seconds on its own and
// longer while the whole suite runs in parallel, so this file allows more than the default.
vi.setConfig({ testTimeout: 60_000 });

async function rulesFor(file: string): Promise<Linter.RulesRecord> {
  // ESLint types the calculated config loosely; the rules record is the part read here.
  const config = (await eslint.calculateConfigForFile(file)) as {
    rules: Linter.RulesRecord;
  };
  return config.rules;
}

async function messagesFor(file: string, source: string): Promise<string[]> {
  const all = await rulesFor(file);
  const rules: Linter.RulesRecord = {};
  for (const name of [...GUARDED, SYNTAX]) {
    const setting = all[name];
    if (setting !== undefined) rules[name] = setting;
  }
  const linter = new Linter();
  return linter
    .verify(source, [
      {
        languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
        rules,
      },
    ])
    .map((message) => message.message);
}

const STORAGE_SOURCES = [
  'sessionStorage.getItem("token");',
  'localStorage.setItem("kcp", "1");',
  'window.sessionStorage.clear();',
  'globalThis.localStorage.getItem("x");',
];

const LOCATION_SOURCES = [
  'export const hash = window.location.hash;',
  'export const both = document.location.href + globalThis.location.hash;',
  'export const { hash } = window.location;',
  'export const query = window["location"].search;',
  'export const page = document.URL;',
  'export const entry = navigation.currentEntry;',
  'addEventListener("hashchange", (event) => event.newURL);',
];

describe('the web storage guard', () => {
  it.each([
    'src/lib/planner/conflicts.ts',
    'src/features/shell/Launcher.tsx',
    'src/entrypoints/background.ts',
    'src/entrypoints/regis.content/index.tsx',
  ])('forbids the page web storage in %s', async (file) => {
    for (const source of STORAGE_SOURCES) {
      const messages = await messagesFor(file, source);
      expect(messages.join(' ')).toMatch(/browser\.storage/);
    }
  });

  it.each([
    'src/features/search/SearchForm.tsx',
    'src/features/web/WebFrame.tsx',
    'src/web/main.tsx',
    'src/web/webSend.ts',
  ])('keeps the network guard beside it in %s', async (file) => {
    for (const source of [
      'fetch("https://example.com");',
      'globalThis.fetch("https://example.com");',
    ]) {
      const messages = await messagesFor(file, source);
      expect(messages.join(' ')).toMatch(/background gateway/);
    }
  });
});

// A bare location global is forbidden in every file, the reader and tests included,
// since each of them reaches the address through window.
const BARE_LOCATION = [
  'export const href = location.href;',
  'export const text = String(location);',
];

describe('the raw address guard', () => {
  it.each([
    'src/features/search/useHashRoute.ts',
    'src/features/shell/useBackToClose.ts',
    'src/lib/routing/locationHash.ts',
    'src/lib/ui/focus.ts',
  ])('forbids a raw address read in %s', async (file) => {
    for (const source of [...LOCATION_SOURCES, ...BARE_LOCATION]) {
      const messages = await messagesFor(file, source);
      expect(messages.join(' ')).toMatch(/hostLocation/);
    }
  });

  it('allows the one shell reader and the tests', async () => {
    for (const file of [
      'src/features/shell/hostLocation.ts',
      'src/features/shell/hostLocation.test.tsx',
    ]) {
      for (const source of LOCATION_SOURCES) {
        expect(await messagesFor(file, source)).toEqual([]);
      }
    }
  });

  it('forbids a bare location global even in the reader and the tests', async () => {
    for (const file of [
      'src/features/shell/hostLocation.ts',
      'src/features/shell/hostLocation.test.tsx',
    ]) {
      for (const source of BARE_LOCATION) {
        const messages = await messagesFor(file, source);
        expect(messages.join(' ')).toMatch(/hostLocation/);
      }
    }
  });

  it('leaves other uses of the names alone', async () => {
    const messages = await messagesFor(
      'src/lib/utils/download.ts',
      'const link = { href: "" }; link.href = "x"; const url = new URL("https://a"); url.hash; function at(location) { return `${location}.x`; }',
    );
    expect(messages).toEqual([]);
  });
});

// The registration helper reads the host page and never acts on it (ADR-0077).
const HOST_ACTIONS = [
  'el.dispatchEvent(new Event("input", { bubbles: true }));',
  'button.click();',
  'form.submit();',
  'form.requestSubmit();',
  'input.value = "01476107";',
  'option.selected = true;',
  'el.focus();',
  'el.setAttribute("aria-selected", "true");',
  'export const key = new KeyboardEvent("keydown");',
  'export const press = new MouseEvent("click");',
  // The same actions reached around a plain member call or a bare constructor name.
  'el["click"]();',
  'HTMLElement.prototype.click.call(button);',
  'Reflect.apply(el.dispatchEvent, el, [event]);',
  'const { click } = button; click.call(button);',
  'HTMLFormElement.prototype.requestSubmit.call(form);',
  'export const press = new window.MouseEvent("click");',
  'export const key = new globalThis.KeyboardEvent("keydown");',
  'Object.assign(input, { value: "01476107" });',
  'button.disabled = false;',
  'button.removeAttribute("disabled");',
  'form.reset();',
  'dialog.showModal();',
];

// What the actuator may still never do, in every form the host action guard knows.
const ACTUATOR_FORBIDDEN = [
  'export const key = new KeyboardEvent("keydown");',
  'export const key = new window.KeyboardEvent("keydown");',
  'el.focus();',
  'el["focus"]();',
  'form.submit();',
  'form.requestSubmit();',
  'HTMLFormElement.prototype.submit.call(form);',
  'option.selected = true;',
  'el.setAttribute("aria-selected", "true");',
  'button.removeAttribute("disabled");',
  'button.disabled = false;',
  'Object.assign(input, { checked: true });',
];

describe('the host action guard', () => {
  it.each([
    'src/features/regis/host/hostDom.ts',
    'src/features/regis/ChecklistRow.tsx',
    'src/lib/regis/checklist.ts',
    'src/lib/routing/registrationRoute.ts',
    'src/lib/api/quietMode.ts',
    'src/entrypoints/regis.content/index.tsx',
  ])('forbids acting on a host control in %s', async (file) => {
    for (const source of HOST_ACTIONS) {
      const messages = await messagesFor(file, source);
      expect(messages.join(' ')).toMatch(/only reads the host page/);
    }
  });

  it('leaves the tests free to build their fixture pages', async () => {
    for (const source of HOST_ACTIONS) {
      expect(
        await messagesFor('src/features/regis/host/hostDom.test.ts', source),
      ).toEqual([]);
    }
  });
});

describe('the host reading egress guard', () => {
  it.each([
    'src/features/regis/host/hostDom.ts',
    'src/features/regis/host/useHostObserver.ts',
    'src/lib/regis/hostObservation.ts',
    'src/lib/regis/observedRow.ts',
  ])('keeps host readings out of storage and messages in %s', async (file) => {
    for (const source of [
      'import { x } from "@/lib/storage/regis";',
      'import { x } from "@/lib/messaging/protocol";',
      'import { logger } from "@/lib/utils/logger";',
      'import { x } from "@/features/diagnostics/store";',
      'import { x } from "../../lib/storage/repo";',
    ]) {
      const messages = await messagesFor(file, source);
      expect(messages.join(' ')).toMatch(/stay in memory/);
    }
  });
});

describe('the surrogate presence check', () => {
  it('is the one place the session store is read', async () => {
    const file = 'src/features/regis/host/surrogate.ts';
    expect(
      await messagesFor(
        file,
        'sessionStorage.getItem("surrogated_student_id");',
      ),
    ).toEqual([]);
    const local = await messagesFor(file, 'localStorage.getItem("x");');
    expect(local.join(' ')).toMatch(/browser\.storage/);
    const elsewhere = await messagesFor(
      'src/features/regis/host/hostDom.ts',
      'sessionStorage.getItem("surrogated_student_id");',
    );
    expect(elsewhere.join(' ')).toMatch(/browser\.storage/);
  });
});

// The fill actuator is the one module that may act on a host control (ADR-0078).
describe('the fill actuator confinement', () => {
  const actuator = 'src/features/regis/fill/hostActuator.ts';

  it('lets the actuator dispatch, click, and write the field', async () => {
    for (const source of [
      'el.dispatchEvent(new Event("input", { bubbles: true }));',
      'el.dispatchEvent(new MouseEvent("click", { bubbles: true }));',
      'button.click();',
      'input.value = "01476107";',
    ]) {
      expect(await messagesFor(actuator, source)).toEqual([]);
    }
  });

  it('still forbids the actuator every other action', async () => {
    for (const source of ACTUATOR_FORBIDDEN) {
      const messages = await messagesFor(actuator, source);
      expect(messages.join(' ')).toMatch(/only writes the field/);
    }
  });

  it.each([
    'src/features/regis/fill/hostControls.ts',
    'src/features/regis/fill/fillEngine.ts',
    'src/features/regis/fill/FillControls.tsx',
    'src/lib/regis/fillPlan.ts',
  ])('forbids acting on a host control in %s', async (file) => {
    for (const source of HOST_ACTIONS) {
      const messages = await messagesFor(file, source);
      expect(messages.join(' ')).toMatch(/only reads the host page/);
    }
  });
});

describe('the student press issuer', () => {
  const source = 'import { issueStudentPress } from "./studentPress";';

  it('is imported by the fill buttons only', async () => {
    expect(
      await messagesFor('src/features/regis/fill/FillControls.tsx', source),
    ).toEqual([]);
    for (const file of [
      'src/features/regis/fill/fillEngine.ts',
      'src/features/regis/fill/hostControls.ts',
      'src/features/regis/HelperCard.tsx',
      'src/entrypoints/regis.content/App.tsx',
    ]) {
      const messages = await messagesFor(file, source);
      expect(messages.join(' ')).toMatch(/Only the fill buttons/);
    }
  });

  it('leaves the press type and its consumer free to import', async () => {
    expect(
      await messagesFor(
        'src/features/regis/fill/fillEngine.ts',
        'import { consumeStudentPress } from "./studentPress";',
      ),
    ).toEqual([]);
  });

  it('keeps the fill engine out of storage and messages', async () => {
    const messages = await messagesFor(
      'src/features/regis/fill/fillEngine.ts',
      'import { x } from "@/lib/storage/regis";',
    );
    expect(messages.join(' ')).toMatch(/stay in memory/);
  });
});

describe('the registration code boundary', () => {
  const REGIS_SOURCES = [
    'import { regisStore } from "@/features/regis/regisStore";',
    'import { x } from "@/lib/regis/hostContract";',
    'import { x } from "../regis/hostContract";',
    'import { x } from "../../features/regis/helperStore";',
  ];

  it.each([
    'src/features/shell/Toaster.tsx',
    'src/features/shell/quietRoute.ts',
    'src/features/plans/PlanSwitcher.tsx',
    'src/features/search/Combobox.tsx',
    'src/features/search/useSearchController.ts',
    'src/features/planner/BlockContextMenu.tsx',
    'src/features/catalog/CatalogPanel.tsx',
    'src/lib/messaging/protocol.ts',
    'src/lib/api/gateway.ts',
    'src/features/web/WebFrame.tsx',
    'src/web/main.tsx',
  ])('keeps registration code out of %s', async (file) => {
    for (const source of REGIS_SOURCES) {
      const messages = await messagesFor(file, source);
      expect(messages.join(' ')).toMatch(/may not import registration code/);
    }
  });

  it('still keeps the press issuer to the fill buttons there', async () => {
    const messages = await messagesFor(
      'src/features/shell/Toaster.tsx',
      'import { issueStudentPress } from "../regis/fill/studentPress";',
    );
    expect(messages.join(' ')).toMatch(/Only the fill buttons/);
  });

  it.each([
    'src/features/shell/Launcher.tsx',
    'src/lib/api/hostCheck.ts',
    'src/lib/api/hostScript.ts',
  ])('names %s as an extension only exception', async (file) => {
    for (const source of REGIS_SOURCES) {
      expect(await messagesFor(file, source)).toEqual([]);
    }
  });

  it('allows a type import, which carries no code', async () => {
    const rules = await rulesFor('src/features/shell/Toaster.tsx');
    const setting = rules['no-restricted-imports'];
    if (setting === undefined) throw new Error('no import restriction');
    const verify = (source: string) =>
      new Linter()
        .verify(source, [
          {
            languageOptions: { parser: tseslint.parser, sourceType: 'module' },
            rules: { 'no-restricted-imports': setting },
          },
        ])
        .map((message) => message.message);
    expect(verify('import type { Kit } from "@/lib/regis/kit";')).toEqual([]);
    expect(verify('import { Kit } from "@/lib/regis/kit";').join(' ')).toMatch(
      /may not import registration code/,
    );
  });
});

describe('the product side of the Worker boundary', () => {
  const NO_WORKER = /Product code may not import the Worker program/;

  it.each([
    'src/lib/api/coreHandlers.ts',
    'src/lib/api/hostCheck.ts',
    'src/features/shell/Header.tsx',
    'src/features/regis/fill/FillControls.tsx',
    'src/features/regis/host/observer.ts',
    'src/lib/planner/conflicts.test.ts',
  ])('refuses a Worker import in %s', async (file) => {
    for (const source of [
      'import { routeFor } from "../../../worker/routes";',
      'import { egress } from "../../worker/egress";',
      'export { egress } from "../lib/../../worker/egress";',
      'import { x } from "@@/worker/handler";',
      'import { x } from "~~/worker";',
    ]) {
      const messages = await messagesFor(file, source);
      expect(messages.join(' ')).toMatch(NO_WORKER);
    }
  });

  it('still allows a module whose name only contains worker', async () => {
    expect(
      await messagesFor(
        'src/features/onboarding/WelcomeLayer.tsx',
        'import { useWorkerHandshake } from "./useWorkerHandshake";',
      ),
    ).toEqual([]);
  });
});

// The web app's own modules stay out of every other product module, so a web only
// module cannot enter the extension graph (ADR-0080). The rule resolves a specifier
// against the importing file, so the samples run with the file's real path.
describe('the web app boundary', () => {
  const RULE = 'kcp/no-web-import';
  const NO_WEB = /Only the web app imports its modules under src\/web/;
  const repository = process.cwd();

  async function webMessagesFor(file: string, source: string) {
    const setting = (await rulesFor(file))[RULE];
    if (setting === undefined) return [];
    const linter = new Linter({ cwd: repository });
    return linter
      .verify(
        source,
        [
          {
            files: ['**/*.{ts,tsx}'],
            languageOptions: { parser: tseslint.parser, sourceType: 'module' },
            plugins: { kcp: kcpPlugin },
            rules: { [RULE]: setting },
          },
        ],
        resolve(repository, file),
      )
      .map((message) => message.message);
  }

  it.each([
    [
      'src/features/shell/uiStore.ts',
      'import { webChrome } from "@/web/webChrome";',
    ],
    [
      'src/entrypoints/regis.content/extensionChrome.ts',
      'import { webChrome } from "~/web/webChrome";',
    ],
    [
      'src/features/web/WebFrame.tsx',
      'import { WebApp } from "../../web/WebApp";',
    ],
    [
      'src/lib/api/gateway.ts',
      'export { createWebSend } from "../../web/webSend";',
    ],
    ['src/features/shell/Header.tsx', 'export * from "@@/src/web/main";'],
    ['src/features/shell/Header.tsx', 'void import("@/web/main");'],
    ['src/lib/env.ts', 'import "../web/page.css?inline";'],
    [
      'src/features/plans/planStore.test.ts',
      'import type { X } from "@/web/WebApp";',
    ],
  ])('refuses an import of src/web in %s', async (file, source) => {
    expect((await webMessagesFor(file, source)).join(' ')).toMatch(NO_WEB);
  });

  it.each([
    [
      'src/features/shell/Header.tsx',
      'import { WebFrame } from "../web/WebFrame";',
    ],
    [
      'src/features/shell/Header.tsx',
      'import { x } from "@/features/web/WebFrame";',
    ],
    ['src/lib/storage/repo.ts', 'import { x } from "../web/installTarget";'],
    ['src/web/main.tsx', 'import { WebApp } from "./WebApp";'],
    ['src/web/WebApp.test.tsx', 'import { webChrome } from "@/web/webChrome";'],
    ['src/features/shell/Header.tsx', 'import { webkit } from "web";'],
  ])('allows %s to import %s', async (file, source) => {
    expect(await webMessagesFor(file, source)).toEqual([]);
  });
});

describe('the Worker boundary', () => {
  const NO_IMPORT = /The Worker imports only zod/;

  it.each([
    'import { x } from "../src/features/shell/Header";',
    'import { x } from "../src/lib/regis/protocol";',
    'import { x } from "../src/lib/contract/auditor";',
    'import { x } from "../src/lib/api/debug/simulation";',
    'import { x } from "../src/lib/api/gateway";',
    'import { x } from "../src/lib/api/../../features/shell/Header";',
    'import { x } from "@/lib/api/proxyContract";',
    'import { browser } from "wxt/browser";',
    'import { x } from "#imports";',
    'import { readFileSync } from "node:fs";',
    'import { it } from "vitest";',
    'import text from "./fixture.json?raw";',
    'import { x } from "../node_modules/wxt/dist/browser/index.mjs";',
    'import { x } from "../tests/e2e/support/fixtures";',
    'import { x } from "../.wxt/types/imports-module";',
    'import { x } from "../scripts/write-names";',
    'import x from "../tests/fixtures/faculty.capture.json";',
    'import text from "../tests/fixtures/faculty.capture.json?raw";',
    'import { x } from "./../src/features/shell/Header";',
    'import { x } from "./sub/../../tests/e2e/support/fixtures";',
    'import { x } from "../src/lib/api/proxyContract.ts?raw";',
    'export { x } from "../src/lib/contract/auditor";',
  ])('refuses %s in the Worker source', async (source) => {
    const messages = await messagesFor('worker/handler.ts', source);
    expect(messages.join(' ')).toMatch(NO_IMPORT);
  });

  it.each([
    'import { z } from "zod";',
    'import { routeFor } from "./routes";',
    'import { x } from "../src/lib/api/proxyContract";',
    'import { x } from "../src/lib/api/upstream";',
    'import { x } from "../src/lib/shell/hostTab";',
    'import { x } from "../src/lib/domain/schemas";',
  ])('allows %s in the Worker source', async (source) => {
    expect(await messagesFor('worker/handler.ts', source)).toEqual([]);
  });

  it('lets a Worker test add the test runner, Node, and raw fixtures', async () => {
    for (const source of [
      'import { it } from "vitest";',
      'import { readFileSync } from "node:fs";',
      'import text from "../site/_headers?raw";',
    ]) {
      expect(await messagesFor('worker/handler.test.ts', source)).toEqual([]);
    }
    for (const source of [
      'import { x } from "../src/lib/contract/auditor";',
      'import { x } from "../tests/e2e/support/fixtures";',
      'import x from "../tests/fixtures/faculty.capture.json";',
      'import text from "../tests/fixtures/../../src/lib/regis/protocol.ts?raw";',
      'import { x } from "../node_modules/wxt/dist/browser/index.mjs";',
    ]) {
      const messages = await messagesFor('worker/handler.test.ts', source);
      expect(messages.join(' ')).toMatch(NO_IMPORT);
    }
  });

  it('lets only a workerd test read the runtime test modules', async () => {
    const runtimeImports = [
      'import { env } from "cloudflare:workers";',
      'import { createExecutionContext } from "cloudflare:test";',
    ];
    for (const source of runtimeImports) {
      expect(await messagesFor('worker/edge.runtime.test.ts', source)).toEqual(
        [],
      );
      for (const file of ['worker/handler.ts', 'worker/handler.test.ts']) {
        const messages = await messagesFor(file, source);
        expect(messages.join(' ')).toMatch(NO_IMPORT);
      }
    }
    for (const source of [
      'import { readFileSync } from "node:fs";',
      'import { connect } from "cloudflare:sockets";',
      'import { x } from "../src/lib/contract/auditor";',
    ]) {
      const messages = await messagesFor('worker/edge.runtime.test.ts', source);
      expect(messages.join(' ')).toMatch(NO_IMPORT);
    }
  });

  it('keeps fetch to the egress module', async () => {
    for (const source of [
      'fetch("https://example.test/");',
      'globalThis.fetch("https://example.test/");',
      'self.fetch("https://example.test/");',
    ]) {
      for (const file of ['worker/handler.ts', 'worker/handler.test.ts']) {
        const messages = await messagesFor(file, source);
        expect(messages.join(' ')).toMatch(/only through worker\/egress\.ts/);
      }
      expect(await messagesFor('worker/egress.ts', source)).toEqual([]);
    }
  });

  it('refuses a dynamic import in the Worker source and tests', async () => {
    for (const source of [
      'export const m = await import("../src/features/shell/Header");',
      'export const m = await import("cloudflare:sockets");',
      'export const m = await import("./routes");',
    ]) {
      for (const file of ['worker/handler.ts', 'worker/handler.test.ts']) {
        const messages = await messagesFor(file, source);
        expect(messages.join(' ')).toMatch(/imports statically/);
      }
    }
  });

  it('refuses the other ways out of the isolate', async () => {
    for (const source of [
      'new WebSocket("wss://example.test/");',
      'new XMLHttpRequest();',
      'new EventSource("https://example.test/");',
      'navigator.sendBeacon("https://example.test/");',
      'import { connect } from "cloudflare:sockets";',
    ]) {
      for (const file of [
        'worker/handler.ts',
        'worker/handler.test.ts',
        'worker/egress.ts',
      ]) {
        const messages = await messagesFor(file, source);
        expect(messages.join(' ')).toMatch(
          /only through worker\/egress\.ts|The Worker imports only zod/,
        );
      }
    }
  });

  it('refuses a call that names fetch as a string in the source', async () => {
    for (const source of [
      'Reflect.get(globalThis, "fetch")("https://example.test/");',
      'Reflect.get(self, `fetch`);',
      'Object.getOwnPropertyDescriptor(globalThis, "fetch");',
    ]) {
      const messages = await messagesFor('worker/handler.ts', source);
      expect(messages.join(' ')).toMatch(/only through worker\/egress\.ts/);
    }
    expect(
      await messagesFor('worker/index.test.ts', 'vi.stubGlobal("fetch", f);'),
    ).toEqual([]);
  });

  it('bans the console, evaluated code, and HTML sinks', async () => {
    const rules = await rulesFor('worker/handler.ts');
    for (const name of ['no-console', 'no-eval', 'no-new-func']) {
      const setting = rules[name];
      expect(Array.isArray(setting) ? setting[0] : setting).toBe(2);
    }
    const messages = await messagesFor(
      'worker/handler.ts',
      'export function f(node) { node.innerHTML = "x"; }',
    );
    expect(messages.join(' ')).toMatch(/Injecting HTML is forbidden/);
  });
});
