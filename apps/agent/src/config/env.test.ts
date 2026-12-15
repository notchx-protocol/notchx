import { describe, expect, it } from 'vitest';

import { loadEnv } from './env.ts';

describe('loadEnv', () => {
  it('defaults to devnet, momentum, investment grade and three calls, read-only without a keypair', () => {
    expect(loadEnv({ AGENT_KEYPAIR_PATH: '', AGENT_INTERVAL_MINUTES: '' })).toMatchObject({
      NOTCHX_API_URL: 'https://api.notchx.site',
      AGENT_RPC_URL: 'https://api.devnet.solana.com',
      AGENT_KEYPAIR_PATH: undefined,
      AGENT_STRATEGY: 'momentum',
      AGENT_MIN_GRADE: 'BBB',
      AGENT_CALLS: 3,
      AGENT_INTERVAL_MINUTES: undefined,
    });
  });

  it('rejects a strategy it does not know', () => {
    expect(() => loadEnv({ AGENT_STRATEGY: 'yolo' })).toThrow(/AGENT_STRATEGY/);
  });

  it('rejects fewer calls than a season needs to win, naming the variable only', () => {
    expect(() => loadEnv({ AGENT_CALLS: '2' })).toThrow(/AGENT_CALLS/);
  });
});
