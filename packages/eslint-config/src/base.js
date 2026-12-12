// @ts-check
/**
 * Base ESLint flat config for every workspace in the NotchX monorepo.
 *
 * Layers, from general to specific:
 *   1. ESLint and typescript-eslint (strict, type-aware)
 *   2. Import hygiene and cycle detection (import-x)
 *   3. Code quality (unicorn, sonarjs, regexp) and security
 *   4. Project rules: configuration access, module boundaries, tests
 *   5. Prettier last, so formatting never conflicts with lint rules
 */
import js from '@eslint/js';
import vitest from '@vitest/eslint-plugin';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier/flat';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import { importX } from 'eslint-plugin-import-x';
import { configs as regexpConfigs } from 'eslint-plugin-regexp';
import security from 'eslint-plugin-security';
import { configs as sonarjsConfigs } from 'eslint-plugin-sonarjs';
import unicorn from 'eslint-plugin-unicorn';
import globals from 'globals';
import { configs as typescriptConfigs } from 'typescript-eslint';

const JS_FILES = ['**/*.{js,mjs,cjs}'];
const TEST_FILES = ['**/*.test.{ts,tsx}', '**/test/**/*.{ts,tsx}'];

/** Files allowed to read `process.env` directly. Everything else imports the validated env module. */
const ENV_READERS = ['**/src/env.ts', '**/*.config.{js,mjs,cjs,ts,mts}'];

/**
 * @param {{ rootDir: string }} options `rootDir` is the monorepo root (pass `import.meta.dirname`).
 */
export function createBaseConfig({ rootDir }) {
  return defineConfig(
    globalIgnores([
      '**/node_modules/',
      '**/dist/',
      '**/.next/',
      '**/.turbo/',
      '**/coverage/',
      '**/next-env.d.ts',
      'docs/',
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
          tsconfigRootDir: rootDir,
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
            project: [`${rootDir}/apps/*/tsconfig.json`, `${rootDir}/packages/*/tsconfig.json`],
          }),
        ],
      },
      rules: {
        // Correctness
        eqeqeq: ['error', 'always'],
        curly: ['error', 'all'],
        'no-console': 'error',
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
            message: 'Read configuration through the validated env module (src/env.ts).',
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
        // Both flag standard names such as env, params, props and rootDir.
        'unicorn/name-replacements': 'off',
        'unicorn/prevent-abbreviations': 'off',
        // These two reject the standard JSDoc/TSDoc layout (`/** ... */` with leading asterisks).
        'unicorn/no-asterisk-prefix-in-documentation-comments': 'off',
        'unicorn/single-line-block-comment-style': 'off',

        // Security: object-injection reports are mostly false positives on typed index access;
        // noUncheckedIndexedAccess already makes those reads explicit.
        'security/detect-object-injection': 'off',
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
      name: 'notchx/tests',
      files: TEST_FILES,
      ...vitest.configs.recommended,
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

    prettier,
  );
}
