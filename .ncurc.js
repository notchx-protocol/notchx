// @ts-check
/**
 * npm-check-updates: `pnpm deps:update` moves every dependency to its latest version,
 * except the ones held to their current major below. Remove a hold once its blocker is gone.
 */
const HELD_TO_MINOR = new Set([
  // typescript-eslint and eslint-config-next support typescript <6.1 (7.x is the native rewrite).
  'typescript',
  // pnpm 11+ cannot be bootstrapped by the pnpm 10 binary through packageManager yet.
  'pnpm',
  // Types must match the Node.js runtime major in .nvmrc, not the newest Node release.
  '@types/node',
]);

/** @type {import('npm-check-updates').RunOptions} */
export default {
  target: (name) => (HELD_TO_MINOR.has(name) ? 'minor' : 'latest'),
  // Same 3-day wait as Dependabot, so a compromised release is likely pulled before we take it.
  cooldown: 3,
};
