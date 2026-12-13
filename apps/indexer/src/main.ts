import { mkdirSync } from 'node:fs';
import path from 'node:path';

import { createCoingeckoClient } from '@notchx/coingecko';
import { openStore } from '@notchx/store';

import { createAttester } from './attest.ts';
import { createMemoCommitter, createSender, signerFromSecret, websocketUrl } from './commit.ts';
import { loadEnv } from './env.ts';
import { errorFields, log } from './log.ts';
import { runIndexer } from './run.ts';

import type { Attester } from './attest.ts';
import type { Committer } from './commit.ts';

const env = loadEnv();
// eslint-disable-next-line security/detect-non-literal-fs-filename -- DATABASE_PATH is validated configuration, not user input.
mkdirSync(path.dirname(env.DATABASE_PATH), { recursive: true });
const store = openStore(env.DATABASE_PATH);
const client = createCoingeckoClient({ apiKey: env.COINGECKO_PRO_API_KEY });

let commit: Committer | undefined;
let attest: Attester | undefined;
if (env.WALLET_PK === undefined) {
  log('warn', 'WALLET_PK is not set; runs will be saved but not committed on Solana');
} else {
  const connection = {
    rpcUrl: env.SOLANA_RPC_URL,
    wsUrl: env.SOLANA_WS_URL ?? websocketUrl(env.SOLANA_RPC_URL),
    signer: await signerFromSecret(env.WALLET_PK),
  };
  const send = createSender(connection);
  commit = createMemoCommitter(send);
  attest = createAttester(connection, send);
  const { signer } = connection;
  log('info', 'Runs will be committed and graded on Solana', {
    cluster: env.SOLANA_CLUSTER,
    wallet: signer.address,
  });
}

/** Logs the outcome; a failed run or a failed commitment sets a non-zero exit code. */
async function runOnce(): Promise<void> {
  try {
    const summary = await runIndexer({
      client,
      store,
      commit,
      attest,
      cluster: env.SOLANA_CLUSTER,
      tokenLimit: env.INDEXER_TOKEN_LIMIT,
    });
    log('info', 'Run complete', { ...summary });
    if (commit !== undefined && summary.signature === null) {
      process.exitCode = 1;
    }
  } catch (error) {
    log('error', 'Run failed', errorFields(error));
    process.exitCode = 1;
  }
}

/** Schedules the next run when the current one ends, so runs never overlap. */
function runEvery(intervalMs: number): void {
  setTimeout(() => {
    void runOnce().finally(() => {
      runEvery(intervalMs);
    });
  }, intervalMs);
}

if (env.INDEXER_INTERVAL_MINUTES === undefined) {
  await runOnce();
  store.close();
} else {
  log('info', 'Running on an interval', { minutes: env.INDEXER_INTERVAL_MINUTES });
  await runOnce();
  runEvery(env.INDEXER_INTERVAL_MINUTES * 60_000);
}
