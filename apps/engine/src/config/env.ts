import path from 'node:path';

import { z } from 'zod';

const REPO_ROOT = path.resolve(import.meta.dirname, '../../../..');

/** Blank values (as in a copied .env.example) count as unset. */
const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === '' ? undefined : value));

const schema = z.object({
  COINGECKO_PRO_API_KEY: z.string().trim().min(1, 'Set COINGECKO_PRO_API_KEY (see .env.example).'),
  DATABASE_PATH: optionalText.transform((value) => value ?? path.join(REPO_ROOT, 'data/notchx.db')),
  /** Signs the on-chain commitment of each run. Without it, runs are not committed. */
  WALLET_PK: optionalText,
  SOLANA_CLUSTER: z.enum(['devnet', 'testnet', 'mainnet-beta']).default('devnet'),
  SOLANA_RPC_URL: z.url().default('https://api.devnet.solana.com'),
  /** Defaults to SOLANA_RPC_URL with a ws(s) scheme. */
  SOLANA_WS_URL: optionalText.pipe(z.url().optional()),
  /** At most 100: a run makes about 3 calls per token, under the Analyst plan's 500 calls/min. */
  ENGINE_TOKEN_LIMIT: z.coerce.number().int().min(1).max(100).default(40),
  /** Opens devnet league seasons this many hours long. Unset, the league is off. */
  LEAGUE_SEASON_HOURS: optionalText
    .transform((value) => (value === undefined ? undefined : Number(value)))
    .pipe(z.number().int().min(1).max(168).optional()),
  /** Each season's entry fee, in (devnet) SOL. */
  LEAGUE_ENTRY_FEE_SOL: z.coerce.number().positive().max(10).default(0.05),
  /** NotchX's share of a pot, in basis points; the program allows at most 2000. */
  LEAGUE_FEE_BPS: z.coerce.number().int().min(0).max(2000).default(1000),
  /** NotchX's commission on what backers win, set once when the arena's config is created. */
  LEAGUE_RAKE_BPS: z.coerce.number().int().min(0).max(1000).default(500),
  /** The share of the winner's prize that goes to its backers, set with the config. */
  LEAGUE_BACKER_SHARE_BPS: z.coerce.number().int().min(0).max(5000).default(2000),
  /** src/seed-book.ts: the directory of seed-1.json to seed-6.json, devnet burner keypairs. */
  SEED_KEYS_DIR: optionalText,
  /** src/seed-book.ts: the test SOL it spreads over a season's agents. */
  SEED_BUDGET_SOL: z.coerce.number().positive().max(6).default(1.5),
  /** src/seed-book.ts: the most it adds a season to keep the odds in standing order. */
  SEED_TOP_UP_BUDGET_SOL: z.coerce.number().min(0).max(6).default(1.5),
  /** src/seed-book.ts: funds the crowd wallets it derives from this key. Unset, no crowd bets. */
  MY_WALLET_PK: optionalText,
  /** src/seed-book.ts: where it reads the open season, its standings and its book. */
  NOTCHX_API_URL: z.url().default('https://api.notchx.site'),
  /** Run on this interval instead of once. */
  ENGINE_INTERVAL_MINUTES: optionalText
    .transform((value) => (value === undefined ? undefined : Number(value)))
    .pipe(z.number().int().min(5).optional()),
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
