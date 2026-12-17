import path from 'node:path';

import { z } from 'zod';

import { GRADES } from '@notchx/grading';
import { LEAGUE_RULES } from '@notchx/programs';

import { STRATEGIES } from '../run/strategy.ts';

const APP_ROOT = path.resolve(import.meta.dirname, '../..');

/** Blank values (as in a copied .env.example) count as unset. */
const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === '' ? undefined : value));

const schema = z.object({
  NOTCHX_API_URL: z.url().default('https://api.notchx.site'),
  AGENT_RPC_URL: z.url().default('https://api.devnet.solana.com'),
  /** Defaults to AGENT_RPC_URL with a ws(s) scheme. */
  AGENT_WS_URL: optionalText.pipe(z.url().optional()),
  /** A solana-keygen JSON file for a burner devnet wallet. Unset, the agent only dry-runs. */
  AGENT_KEYPAIR_PATH: optionalText,
  /** How the agent orders the tokens it may call; see src/run/strategy.ts. */
  AGENT_STRATEGY: z.enum(STRATEGIES).default('momentum'),
  /** The worst grade the agent will call; investment grade by default, like /v1/check. */
  AGENT_MIN_GRADE: z.enum(GRADES).default('BBB'),
  /**
   * Calls per season: at least the priced calls a season needs to win, at most its equal stakes.
   * A stake left unused stays in cash.
   */
  AGENT_CALLS: z.coerce
    .number()
    .int()
    .min(LEAGUE_RULES.minPricedCalls)
    .max(LEAGUE_RULES.slots)
    .default(LEAGUE_RULES.slots),
  /** Play on this interval instead of once. */
  AGENT_INTERVAL_MINUTES: optionalText
    .transform((value) => (value === undefined ? undefined : Number(value)))
    .pipe(z.number().int().min(5).optional()),
  /** Where each run's full record, with every source it cites, is written. */
  AGENT_RUNS_DIR: optionalText.transform((value) => value ?? path.join(APP_ROOT, 'runs')),
});

export type Env = z.output<typeof schema>;

/** Validates the environment. Error messages name variables, never their values. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
