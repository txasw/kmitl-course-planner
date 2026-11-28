// The Worker tests read the committed fixtures and site files through the test runner's
// raw import, since the Worker program types no Node API. The Worker source never
// imports this way: its lint rule allows only zod and its own modules.
declare module '*?raw' {
  const text: string;
  export default text;
}

// The two runtime modules the workerd tests import, typed only as far as they use them.
// The environment is left unknown, so a test reads it through the Worker's own check.
declare module 'cloudflare:workers' {
  export const env: unknown;
}

declare module 'cloudflare:test' {
  interface TestExecutionContext {
    waitUntil(promise: Promise<unknown>): void;
    passThroughOnException(): void;
  }
  export function createExecutionContext(): TestExecutionContext;
  export function waitOnExecutionContext(
    context: TestExecutionContext,
  ): Promise<void>;
}
