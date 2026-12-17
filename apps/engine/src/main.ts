import { mkdirSync } from 'node:fs';
import path from 'node:path';

import { createCoingeckoClient } from '@notchx/coingecko';
import { LEAGUE_ADMIN } from '@notchx/programs';
import { createSender, onCluster, signerFromSecret, websocketUrl } from '@notchx/programs/send';
import { openStore } from '@notchx/store';

import { loadEnv } from './config/env.ts';
import { openCallMints, storedLeagueChain } from './league/chain.ts';
import { runLeague } from './league/operator.ts';
import { errorFields, log } from './lib/log.ts';
import { firstDelayMs } from './lib/schedule.ts';
import { runRating } from './rating/run.ts';
import { createAttester } from './solana/attest.ts';
import { createMemoCommitter } from './solana/commit.ts';

import type { Attester } from './solana/attest.ts';
import type { Committer } from './solana/commit.ts';

const env = loadEnv();
// eslint-disable-next-line security/detect-non-literal-fs-filename -- DATABASE_PATH is validated configuration, not user input.
mkdirSync(path.dirname(env.DATABASE_PATH), { recursive: true });
const store = openStore(env.DATABASE_PATH);
const client = createCoingeckoClient({ apiKey: env.COINGECKO_PRO_API_KEY });

let commit: Committer | undefined;
let attest: Attester | undefined;
let league: (() => ReturnType<typeof runLeague>) | undefined;
let called: (() => string[]) | undefined;
if (env.WALLET_PK === undefined) {
  log('warn', 'WALLET_PK is not set; runs will be saved but not committed on Solana');
} else {
  const connection = {
    rpcUrl: env.SOLANA_RPC_URL,
    wsUrl: env.SOLANA_WS_URL ?? websocketUrl(env.SOLANA_RPC_URL),
    signer: await signerFromSecret(env.WALLET_PK, 'WALLET_PK'),
  };
  const send = onCluster(createSender(connection), connection.rpcUrl, env.SOLANA_CLUSTER);
  commit = createMemoCommitter(send);
  attest = createAttester(connection, send);
  const { signer } = connection;
  log('info', 'Runs will be committed and graded on Solana', {
    cluster: env.SOLANA_CLUSTER,
    wallet: signer.address,
  });
  const seasonHours = env.LEAGUE_SEASON_HOURS;
  if (seasonHours !== undefined && signer.address !== LEAGUE_ADMIN) {
    log('warn', 'The league is off: WALLET_PK is not the league admin');
  } else if (seasonHours !== undefined) {
    const chain = storedLeagueChain(store);
    const config = {
      seasonHours,
      entryFee: BigInt(Math.round(env.LEAGUE_ENTRY_FEE_SOL * 1e9)),
      feeBps: env.LEAGUE_FEE_BPS,
      rakeBps: env.LEAGUE_RAKE_BPS,
      backerShareBps: env.LEAGUE_BACKER_SHARE_BPS,
    };
    league = () => runLeague({ store, chain, send, config });
    called = () => {
      try {
        return openCallMints(chain);
      } catch (error) {
        log('warn', 'Could not read the open calls', errorFields(error));
        return [];
      }
    };
    log('info', 'League seasons will be run on Solana', { seasonHours });
  }
}

/** Scores, closes and opens league seasons. A failure here never fails the run. */
async function updateLeague(): Promise<void> {
  if (league === undefined) {
    return;
  }
  try {
    log('info', 'League updated', { ...(await league()) });
  } catch (error) {
    log('warn', 'League update failed', errorFields(error));
  }
}

/** Logs the outcome; a failed run or a failed commitment sets a non-zero exit code. */
async function runOnce(): Promise<void> {
  try {
    const summary = await runRating({
      client,
      store,
      commit,
      attest,
      cluster: env.SOLANA_CLUSTER,
      tokenLimit: env.ENGINE_TOKEN_LIMIT,
      called,
    });
    log('info', 'Run complete', { ...summary });
    if (commit !== undefined && summary.signature === null) {
      process.exitCode = 1;
    }
  } catch (error) {
    log('error', 'Run failed', errorFields(error));
    process.exitCode = 1;
  }
  await updateLeague();
}

/** Schedules the next run when the current one ends, so runs never overlap. */
function runEvery(intervalMs: number, delayMs = intervalMs): void {
  setTimeout(() => {
    void runOnce().finally(() => {
      runEvery(intervalMs);
    });
  }, delayMs);
}

if (env.ENGINE_INTERVAL_MINUTES === undefined) {
  await runOnce();
  store.close();
} else {
  const intervalMs = env.ENGINE_INTERVAL_MINUTES * 60_000;
  const lastRun = store.latestRun();
  const now = Date.now();
  const delayMs = firstDelayMs(lastRun?.commitment?.committedAt ?? lastRun?.asOf, now, intervalMs);
  log('info', 'Running on an interval', {
    minutes: env.ENGINE_INTERVAL_MINUTES,
    firstRunAt: new Date(now + delayMs).toISOString(),
  });
  runEvery(intervalMs, delayMs);
}
