import { defineConfig } from 'vitest/config';

/**
 * One Vitest run for the whole monorepo, split into three suites:
 * - unit:        `src/**\/*.test.ts` next to the code, no I/O
 * - integration: `test/integration/**`, real module wiring with fakes at the edges
 * - regression:  `test/regression/**`, pinned behaviour and recorded payloads that must not drift
 */
const suite = (name: string, include: string) => ({
  extends: true as const,
  test: { name, include: [`{apps,packages}/*/${include}`] },
});

export default defineConfig({
  // Each app's own tsconfig `paths` (e.g. `@/*` in apps/web).
  resolve: { tsconfigPaths: true },
  test: {
    projects: [
      suite('unit', 'src/**/*.test.{ts,tsx}'),
      suite('integration', 'test/integration/**/*.test.{ts,tsx}'),
      suite('regression', 'test/regression/**/*.test.{ts,tsx}'),
    ],
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'lcov'],
      include: ['{apps,packages}/*/src/**/*.{ts,tsx}'],
      exclude: ['**/*.test.{ts,tsx}', '**/*.d.ts'],
    },
  },
});
