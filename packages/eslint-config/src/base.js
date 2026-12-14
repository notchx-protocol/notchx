// @ts-check
/**
 * Base ESLint flat config for every workspace in the NotchX monorepo.
 *
 * Layers, from general to specific:
 *   1. ESLint and typescript-eslint (strict, type-aware)
 *   2. Import hygiene and cycle detection (import-x)
 *   3. Code quality (unicorn, sonarjs, regexp) and security
 *   4. Project rules: configuration access, module boundaries, tests
 *   5. React apps: Next.js (Core Web Vitals), hooks and accessibility
 *   6. Prettier last, so formatting never conflicts with lint rules
 */
import js from '@eslint/js';
import next from '@next/eslint-plugin-next';
import vitest from '@vitest/eslint-plugin';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier/flat';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import { importX } from 'eslint-plugin-import-x';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import { configs as regexpConfigs } from 'eslint-plugin-regexp';
import security from 'eslint-plugin-security';
import { configs as sonarjsConfigs } from 'eslint-plugin-sonarjs';
import unicorn from 'eslint-plugin-unicorn';
import globals from 'globals';
import { configs as typescriptConfigs } from 'typescript-eslint';

const JS_FILES = ['**/*.{js,mjs,cjs}'];
const REACT_FILES = ['apps/{web,docs}/**/*.{ts,tsx}'];
/** Plain scripts served to browsers as is (the static landing site). */
const BROWSER_SCRIPTS = ['apps/landing/public/**/*.js'];
const TEST_FILES = ['**/*.test.{ts,tsx}', '**/test/**/*.{ts,tsx}'];

/** Files allowed to read `process.env` directly. Everything else imports the validated env module. */
const ENV_READERS = ['**/src/env.ts', '**/src/config/env.ts', '**/*.config.{js,mjs,cjs,ts,mts}'];

/**
 * @param {{ rootDirectory: string }} options `rootDirectory` is the monorepo root (pass `import.meta.dirname`).
 */
export function createBaseConfig({ rootDirectory }) {
  return defineConfig(
    globalIgnores([
      '**/node_modules/',
      '**/dist/',
      '**/.next/',
      '**/.turbo/',
      '**/coverage/',
      '**/next-env.d.ts',
      'docs/',
      // Rust and Anchor build output (programs/), including generated TypeScript types.
      'target/',
    ]),

    {
      name: 'notchx/linter-options',
      linterOptions: {
        reportUnusedDisableDirectives: 'error',
        reportUnusedInlineConfigs: 'error',
      },
    },

    js.configs.recommended,
    typescriptConfigs.strictTypeChecked,
    typescriptConfigs.stylisticTypeChecked,
    {
      name: 'notchx/language-options',
      languageOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        globals: { ...globals.node },
        parserOptions: {
          projectService: true,
          tsconfigRootDir: rootDirectory,
        },
      },
    },

    importX.flatConfigs.recommended,
    importX.flatConfigs.typescript,
    unicorn.configs.recommended,
    sonarjsConfigs.recommended,
    security.configs.recommended,
    regexpConfigs['flat/recommended'],

    {
      name: 'notchx/rules',
      settings: {
        'import-x/resolver-next': [
          createTypeScriptImportResolver({
            alwaysTryTypes: true,
            // One tsconfig per workspace is intentional, so the multiple-projects notice is noise.
            noWarnOnMultipleProjects: true,
            project: [
              `${rootDirectory}/apps/*/tsconfig.json`,
              `${rootDirectory}/packages/*/tsconfig.json`,
            ],
          }),
        ],
      },
      rules: {
        // Correctness
        eqeqeq: ['error', 'always'],
        curly: ['error', 'all'],
        'no-console': 'error',
        // Independent requests run concurrently; sequential ones use `for await` or recursion.
        'no-await-in-loop': 'error',
        '@typescript-eslint/no-base-to-string': ['error', { checkUnknown: true }],
        'no-param-reassign': 'error',
        'no-else-return': ['error', { allowElseIf: false }],
        'object-shorthand': 'error',
        'prefer-template': 'error',

        // Configuration is read once, validated, then passed around as typed values.
        'no-restricted-properties': [
          'error',
          {
            object: 'process',
            property: 'env',
            message:
              'Read configuration through the validated env module (src/env.ts or src/config/env.ts).',
          },
        ],

        // TypeScript
        '@typescript-eslint/consistent-type-imports': [
          'error',
          { prefer: 'type-imports', fixStyle: 'separate-type-imports' },
        ],
        '@typescript-eslint/consistent-type-exports': 'error',
        '@typescript-eslint/no-import-type-side-effects': 'error',
        '@typescript-eslint/no-unused-vars': [
          'error',
          {
            argsIgnorePattern: '^_',
            varsIgnorePattern: '^_',
            caughtErrors: 'all',
            caughtErrorsIgnorePattern: '^_',
          },
        ],
        '@typescript-eslint/prefer-readonly': 'error',
        '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
        '@typescript-eslint/switch-exhaustiveness-check': [
          'error',
          { considerDefaultExhaustiveForUnions: true },
        ],

        // Imports
        'import-x/consistent-type-specifier-style': ['error', 'prefer-top-level'],
        'import-x/first': 'error',
        'import-x/newline-after-import': 'error',
        'import-x/no-cycle': 'error',
        'import-x/no-duplicates': 'error',
        'import-x/no-extraneous-dependencies': 'error',
        'import-x/no-self-import': 'error',
        'import-x/no-useless-path-segments': 'error',
        'import-x/order': [
          'error',
          {
            groups: ['builtin', 'external', 'internal', 'parent', 'sibling', 'index', 'type'],
            pathGroups: [{ pattern: '@notchx/**', group: 'internal' }],
            pathGroupsExcludedImportTypes: ['builtin'],
            'newlines-between': 'always',
            alphabetize: { order: 'asc', caseInsensitive: true },
          },
        ],

        // Unicorn: keep the useful defaults, drop the ones that fight common TypeScript idioms.
        'unicorn/filename-case': ['error', { case: 'kebabCase' }],
        'unicorn/no-null': 'off', // JSON APIs and Coingecko payloads use null on purpose.
        // Spell names out, except `env`: every app reads configuration through `src/env.ts`.
        'unicorn/name-replacements': [
          'error',
          // generateStaticParams is a Next.js export name, fixed by the framework.
          { replacements: { env: false }, allowList: { generateStaticParams: true } },
        ],
        // These two reject the standard JSDoc/TSDoc layout (`/** ... */` with leading asterisks).
        'unicorn/no-asterisk-prefix-in-documentation-comments': 'off',
        'unicorn/single-line-block-comment-style': 'off',

        // Security: object-injection reports are mostly false positives on typed index access;
        // noUncheckedIndexedAccess already makes those reads explicit.
        'security/detect-object-injection': 'off',
      },
    },

    {
      ...reactHooks.configs.flat.recommended,
      name: 'notchx/react-hooks',
      files: REACT_FILES,
    },

    {
      name: 'notchx/react',
      files: REACT_FILES,
      settings: { next: { rootDir: ['apps/web/', 'apps/docs/'] } },
      plugins: {
        // Its rule types predate ESLint 10's stricter `Plugin` type; the rules run fine.
        '@next/next': /** @type {import('eslint').ESLint.Plugin} */ (next),
        'jsx-a11y': jsxA11y,
      },
      languageOptions: {
        globals: { ...globals.browser },
        parserOptions: { ecmaFeatures: { jsx: true } },
      },
      rules: {
        // eslint-disable-next-line import-x/no-named-as-default-member -- CommonJS: `configs` exists only on the default export at runtime.
        ...next.configs['core-web-vitals'].rules,
        ...jsxA11y.flatConfigs.recommended.rules,
      },
    },

    {
      // The Coingecko client carries the API key, so browser apps must go through apps/api.
      name: 'notchx/server-only',
      files: ['apps/web/**', 'apps/docs/**', 'apps/landing/**'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['@notchx/coingecko', '@notchx/coingecko/*'],
                message: 'The Coingecko client is server-only. Fetch grades from apps/api instead.',
              },
            ],
          },
        ],
      },
    },

    {
      name: 'notchx/env-readers',
      files: ENV_READERS,
      rules: { 'no-restricted-properties': 'off' },
    },

    {
      name: 'notchx/package-boundaries',
      files: ['packages/**/*.ts'],
      rules: { '@typescript-eslint/explicit-module-boundary-types': 'error' },
    },

    {
      // The preset first: it carries its own `name` and `files`, which these override.
      ...vitest.configs.recommended,
      name: 'notchx/tests',
      files: TEST_FILES,
      rules: {
        ...vitest.configs.recommended.rules,
        'vitest/consistent-test-it': ['error', { fn: 'it' }],
        'vitest/max-nested-describe': ['error', { max: 3 }],
        'vitest/no-disabled-tests': 'error',
        'vitest/no-focused-tests': 'error',
        'vitest/prefer-strict-equal': 'error',
        'vitest/require-top-level-describe': 'error',
        'sonarjs/no-duplicate-string': 'off', // Repeated literals are normal in test inputs.
      },
    },

    {
      name: 'notchx/javascript',
      files: JS_FILES,
      extends: [typescriptConfigs.disableTypeChecked],
    },

    {
      name: 'notchx/browser-scripts',
      files: BROWSER_SCRIPTS,
      languageOptions: { globals: { ...globals.browser } },
    },

    prettier,
  );
}
