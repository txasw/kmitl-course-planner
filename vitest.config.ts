import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Mirror the WXT @ alias so component tests resolve @/ imports the same way
    // the extension build does.
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  define: {
    // Mirror a production build so IS_DEBUG resolves to a literal in tests.
    __KCP_DEBUG__: 'false',
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'jsdom',
          setupFiles: ['./tests/setup.ts'],
          include: [
            'src/**/*.{test,spec}.{ts,tsx}',
            'tests/scripts/**/*.test.ts',
            'tests/site/**/*.test.ts',
          ],
        },
      },
      // The Worker runs on a runtime with no DOM, so its tests run in Node, never in
      // jsdom, over the handler with stubbed upstream fetches.
      {
        extends: true,
        test: {
          name: 'worker-node',
          environment: 'node',
          include: ['worker/**/*.test.ts'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/lib/**'],
      exclude: ['**/*.{test,spec}.{ts,tsx}'],
      // The brief gates line coverage on the pure domain layer only.
      thresholds: {
        'src/lib/**': { lines: 85 },
      },
    },
  },
});
