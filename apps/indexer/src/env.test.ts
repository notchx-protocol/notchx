import { describe, expect, it } from 'vitest';

import { loadEnv } from './env.ts';

describe('loadEnv', () => {
  it('applies defaults and treats blank values as unset', () => {
    const env = loadEnv({
      COINGECKO_PRO_API_KEY: 'key',
      DATABASE_PATH: '',
      WALLET_PK: '',
      SOLANA_WS_URL: '',
    });

    expect(env).toMatchObject({
      SOLANA_CLUSTER: 'devnet',
      SOLANA_RPC_URL: 'https://api.devnet.solana.com',
      INDEXER_TOKEN_LIMIT: 40,
      LEAGUE_ENTRY_FEE_SOL: 0.05,
      LEAGUE_FEE_BPS: 1000,
      LEAGUE_RAKE_BPS: 500,
      LEAGUE_BACKER_SHARE_BPS: 2000,
    });
    expect(env.LEAGUE_SEASON_HOURS).toBeUndefined();
    expect([env.WALLET_PK, env.SOLANA_WS_URL, env.INDEXER_INTERVAL_MINUTES]).toStrictEqual([
      undefined,
      undefined,
      undefined,
    ]);
    expect(env.DATABASE_PATH).toMatch(/data[/\\]notchx\.db$/);
  });

  it('names invalid variables without echoing any value', () => {
    const secret = 'do-not-print-this-value';

    expect(() =>
      loadEnv({ COINGECKO_PRO_API_KEY: '', WALLET_PK: secret, SOLANA_RPC_URL: secret }),
    ).toThrow(/COINGECKO_PRO_API_KEY[\s\S]*SOLANA_RPC_URL/);
    expect(() => loadEnv({ WALLET_PK: secret, SOLANA_RPC_URL: secret })).not.toThrow(secret);
  });
});
