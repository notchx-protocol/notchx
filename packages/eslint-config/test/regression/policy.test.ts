import path from 'node:path';

import { ESLint } from 'eslint';
import { configs as typescriptConfigs } from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import type { Linter } from 'eslint';

/**
 * Guards the project-specific lint policy. Dependencies move to their latest versions
 * (`pnpm deps:update`), so a plugin release must not silently drop one of these rules.
 */
const rootDirectory = path.resolve(import.meta.dirname, '../../../..');
const eslint = new ESLint({ cwd: rootDirectory });

async function lint(code: string, relativePath: string): Promise<Linter.LintMessage[]> {
  const [result] = await eslint.lintText(code, {
    filePath: path.join(rootDirectory, relativePath),
  });
  return result?.messages ?? [];
}

async function ruleIds(code: string, relativePath: string): Promise<(string | null)[]> {
  const messages = await lint(code, relativePath);
  return messages.map((message) => message.ruleId);
}

/**
 * The type-aware parser only accepts files that exist, so React rules (which need no types)
 * are checked on virtual files with type information switched off.
 */
const untypedEslint = new ESLint({
  cwd: rootDirectory,
  overrideConfig: { ...typescriptConfigs.disableTypeChecked, files: ['apps/web/**'] },
});

async function untypedRuleIds(code: string, relativePath: string): Promise<(string | null)[]> {
  const [result] = await untypedEslint.lintText(code, {
    filePath: path.join(rootDirectory, relativePath),
  });
  return (result?.messages ?? []).map((message) => message.ruleId);
}

describe('eslint policy', { timeout: 30_000 }, () => {
  it('blocks process.env access outside env modules', async () => {
    await expect(
      ruleIds('export const key = process.env.KEY;\n', 'apps/api/src/server.js'),
    ).resolves.toContain('no-restricted-properties');
  });

  it('allows process.env in config files', async () => {
    await expect(
      ruleIds('export default { key: process.env.KEY };\n', 'apps/api/vitest.config.js'),
    ).resolves.not.toContain('no-restricted-properties');
  });

  it('rejects console output', async () => {
    await expect(
      ruleIds("console.log('debug');\n", 'packages/sample/src/index.js'),
    ).resolves.toContain('no-console');
  });

  it('enforces alphabetical import order', async () => {
    const code =
      "import path from 'node:path';\nimport fs from 'node:fs';\n\nexport { fs, path };\n";
    await expect(ruleIds(code, 'packages/sample/src/index.js')).resolves.toContain(
      'import-x/order',
    );
  });

  it('rejects await inside loops', async () => {
    const code =
      'export async function run(jobs) {\n  for (const job of jobs) {\n    await job();\n  }\n}\n';
    await expect(ruleIds(code, 'packages/sample/src/index.js')).resolves.toContain(
      'no-await-in-loop',
    );
  });

  it('requires descriptive names', async () => {
    await expect(
      ruleIds("export const dir = '.';\n", 'packages/sample/src/index.js'),
    ).resolves.toContain('unicorn/name-replacements');
  });

  it('allows env as a name', async () => {
    await expect(ruleIds('export const env = {};\n', 'apps/api/src/env.js')).resolves.not.toContain(
      'unicorn/name-replacements',
    );
  });

  it.each(['apps/web/src/page.js', 'apps/landing/src/page.js'])(
    'keeps the Coingecko client out of %s',
    async (filePath) => {
      await expect(
        ruleIds("export { createCoingeckoClient } from '@notchx/coingecko';\n", filePath),
      ).resolves.toContain('no-restricted-imports');
    },
  );

  it('checks accessibility in the web app', async () => {
    const code = 'export function Logo() {\n  return <img src="/logo.png" />;\n}\n';
    await expect(untypedRuleIds(code, 'apps/web/src/logo.tsx')).resolves.toContain(
      'jsx-a11y/alt-text',
    );
  });

  it('enforces the rules of hooks in the web app', async () => {
    const code =
      "import { useState } from 'react';\n\nexport function useToggle(on: boolean) {\n  if (on) {\n    useState(0);\n  }\n}\n";
    await expect(untypedRuleIds(code, 'apps/web/src/toggle.ts')).resolves.toContain(
      'react-hooks/rules-of-hooks',
    );
  });

  it('gives landing scripts browser globals', async () => {
    await expect(
      ruleIds("document.title = 'NotchX';\n", 'apps/landing/public/sample.js'),
    ).resolves.not.toContain('no-undef');
  });

  it('reports unused disable directives as errors', async () => {
    const messages = await lint(
      '// eslint-disable-next-line no-console\nexport const value = 1;\n',
      'packages/sample/src/index.js',
    );
    expect(messages).toContainEqual(expect.objectContaining({ ruleId: null, severity: 2 }));
  });
});
