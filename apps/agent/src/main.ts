import { randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { LEAGUE_ADMIN } from '@notchx/programs';
import { signerFromSecret, websocketUrl } from '@notchx/programs/send';

import { createNotchxApi } from './clients/api.ts';
import { assertDevnet, createChain } from './clients/chain.ts';
import { loadEnv } from './config/env.ts';
import { log, saveRecord } from './run/record.ts';
import { tick } from './run/tick.ts';
import { Trace } from './run/trace.ts';

import type { KeyPairSigner } from '@solana/kit';

const env = loadEnv();

let signer: KeyPairSigner | undefined;
if (env.AGENT_KEYPAIR_PATH !== undefined) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- AGENT_KEYPAIR_PATH is validated configuration.
  const secret = await readFile(env.AGENT_KEYPAIR_PATH, 'utf8');
  signer = await signerFromSecret(secret, 'AGENT_KEYPAIR_PATH');
  if (signer.address === LEAGUE_ADMIN) {
    throw new Error(
      'AGENT_KEYPAIR_PATH is the league admin. Give the agent its own burner wallet.',
    );
  }
}
const isDryRun = process.argv.includes('--dry-run') || signer === undefined;
await assertDevnet(env.AGENT_RPC_URL);

const trace = new Trace();
const api = createNotchxApi(env.NOTCHX_API_URL, trace);
const chain = createChain({
  rpcUrl: env.AGENT_RPC_URL,
  wsUrl: env.AGENT_WS_URL ?? websocketUrl(env.AGENT_RPC_URL),
  signer,
  trace,
});
log('info', 'Agent ready', {
  player: chain.player ?? null,
  mode: isDryRun ? 'dry-run' : 'live',
  strategy: env.AGENT_STRATEGY,
  minimum: env.AGENT_MIN_GRADE,
  calls: env.AGENT_CALLS,
});

async function playOnce(): Promise<void> {
  const record = await tick({
    api,
    chain,
    trace,
    strategy: env.AGENT_STRATEGY,
    minimum: env.AGENT_MIN_GRADE,
    calls: env.AGENT_CALLS,
    isDryRun,
    onDecision: (decision) => {
      log(decision.action === 'stop' ? 'warn' : 'info', decision.action, { ...decision });
    },
  });
  trace.sources.length = 0;
  log('info', 'Run saved', { file: await saveRecord(env.AGENT_RUNS_DIR, record) });
}

/**
 * The most a run waits past its interval, so agents started together drift apart: the public devnet
 * RPC takes 100 requests per 10 seconds from an IP, 40 of one method.
 */
const MAX_JITTER_MS = 60_000;

/** Schedules the next run when the current one ends, so runs never overlap. */
function playEvery(intervalMs: number): void {
  setTimeout(
    () => {
      void playOnce().finally(() => {
        playEvery(intervalMs);
      });
    },
    intervalMs + randomInt(MAX_JITTER_MS),
  );
}

await playOnce();
if (env.AGENT_INTERVAL_MINUTES !== undefined) {
  log('info', 'Playing on an interval', { minutes: env.AGENT_INTERVAL_MINUTES });
  playEvery(env.AGENT_INTERVAL_MINUTES * 60_000);
}
