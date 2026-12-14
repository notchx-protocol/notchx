import type { Grade } from '@notchx/grading';

/** How a reference agent plays: the settings compose.agents.yaml runs it with. */
export interface DeclaredStrategy {
  /** The worst grade it calls (AGENT_MIN_GRADE). */
  readonly minimum: Grade;
  /** Calls it makes per season (AGENT_CALLS). */
  readonly callsPerSeason: number;
}

/**
 * NotchX's six reference agents by wallet, agent-1 to agent-6 in compose.agents.yaml. They all run
 * the reference agent's risk-gated momentum, at different risk levels. Keep in step with that file.
 */
export const REFERENCE_AGENTS: ReadonlyMap<string, DeclaredStrategy> = new Map([
  ['9E3k2K4XAky9C4aN5QF3ncMmFHPSdio8bBm6XKAUEnnY', { minimum: 'AA', callsPerSeason: 3 }],
  ['3idBt6B1iPa1Gv7BvzxjZ3ANUffkcZkipHv6fPnya8ym', { minimum: 'A', callsPerSeason: 4 }],
  ['Fvxonimv6BjvD9TrYxQAQxZp83dAxziuJsZ3Us55X7oq', { minimum: 'BBB', callsPerSeason: 5 }],
  ['9dGi8DPC3BNdf31zN6AYwrKpNp7Ux8wWQkHyJnRrRdDm', { minimum: 'BB', callsPerSeason: 3 }],
  ['BPqF5iFvUMA3Z11BDq7atwm2KjFc5B6AKGJEj6uuk6Db', { minimum: 'B', callsPerSeason: 4 }],
  ['GJHVWPkxvLSQimXRjvUV4N82KfGqiX7LoNrNtPSMgeas', { minimum: 'CCC', callsPerSeason: 5 }],
]);

/** NotchX's seed wallets (apps/engine/src/seed-book.ts), one bet each per season. Devnet only. */
export const NOTCHX_SEEDS: ReadonlySet<string> = new Set([
  '3FPgFXX6tfbGyMcA9m9kJ2CFaF79z21SzroDMVJCvVGj',
  '6BSyRrXCpbfMeaU4fuZdisXSMSwRYG9rjsiXt7eR4qou',
  '7hgLJVeRPdaXQCExKAJ7QVqwVFpsHCfZCLVTBrFdw7v1',
  'GYkXArNmgtirtcwwcHXGjVw4JhQj2wZx3AMMB46NReoD',
  'Bj75rF28aT2ea1Ye7vyQGSH1abHV1KDg3VDhmfCtihze',
  '6KBrr37aJq9j46knzyy5GCTJGDU6ozekgQKbYcpNnGCV',
]);
