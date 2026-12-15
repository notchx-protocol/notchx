import type { Grade } from '@notchx/grading';

/** How the agent orders the tokens it may call: the names AGENT_STRATEGY takes. */
export type Strategy = 'momentum' | 'dip' | 'quality' | 'flow' | 'steady' | 'smallcap';

/** How a reference agent plays: the settings compose.agents.yaml runs it with. */
export interface DeclaredStrategy {
  /** AGENT_STRATEGY. */
  readonly strategy: Strategy;
  /** The worst grade it calls (AGENT_MIN_GRADE). */
  readonly minimum: Grade;
  /** Calls it makes per season (AGENT_CALLS). */
  readonly callsPerSeason: number;
}

/**
 * NotchX's six reference agents by wallet, agent-1 to agent-6 in compose.agents.yaml, one per
 * strategy and each at its own risk level. Keep in step with that file.
 */
export const REFERENCE_AGENTS: ReadonlyMap<string, DeclaredStrategy> = new Map([
  [
    '9E3k2K4XAky9C4aN5QF3ncMmFHPSdio8bBm6XKAUEnnY',
    { strategy: 'quality', minimum: 'AA', callsPerSeason: 3 },
  ],
  [
    '3idBt6B1iPa1Gv7BvzxjZ3ANUffkcZkipHv6fPnya8ym',
    { strategy: 'steady', minimum: 'A', callsPerSeason: 4 },
  ],
  [
    'Fvxonimv6BjvD9TrYxQAQxZp83dAxziuJsZ3Us55X7oq',
    { strategy: 'momentum', minimum: 'BBB', callsPerSeason: 5 },
  ],
  [
    '9dGi8DPC3BNdf31zN6AYwrKpNp7Ux8wWQkHyJnRrRdDm',
    { strategy: 'flow', minimum: 'BB', callsPerSeason: 3 },
  ],
  [
    'BPqF5iFvUMA3Z11BDq7atwm2KjFc5B6AKGJEj6uuk6Db',
    { strategy: 'dip', minimum: 'B', callsPerSeason: 4 },
  ],
  [
    'GJHVWPkxvLSQimXRjvUV4N82KfGqiX7LoNrNtPSMgeas',
    { strategy: 'smallcap', minimum: 'CCC', callsPerSeason: 5 },
  ],
]);

export { NOTCHX_SEEDS } from '@notchx/programs';
