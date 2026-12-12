import type { CoingeckoClient } from '@notchx/coingecko';
import { METHODOLOGY_VERSION } from '@notchx/grading';
import type { RatingEntry, Store } from '@notchx/store';

import { discoverTokens } from './discover.ts';
import { gradeToken } from './grade.ts';
import { errorFields, log } from './log.ts';
import { buildPayload, memoText } from './payload.ts';

import type { Committer } from './commit.ts';

export interface RunOptions {
  readonly client: CoingeckoClient;
  readonly store: Store;
  readonly tokenLimit: number;
  readonly cluster: string;
  /** Without a committer the run is saved but not committed on Solana. */
  readonly commit: Committer | undefined;
  readonly now?: () => Date;
}

export interface RunSummary {
  readonly runId: number;
  readonly rated: number;
  readonly skipped: number;
  readonly sha256: string;
  readonly signature: string | null;
}

/** Discovers, grades and saves one run, then commits its payload hash on Solana. */
export async function runIndexer(options: RunOptions): Promise<RunSummary> {
  const now = options.now ?? (() => new Date());
  const startedAt = now();
  const asOf = startedAt.toISOString();
  const addresses = await discoverTokens(options.client, options.tokenLimit);

  // ponytail: grades every token at once; fine while INDEXER_TOKEN_LIMIT keeps a run under the
  // plan's rate limit. Add a concurrency limit if that limit or the plan changes.
  const results = await Promise.allSettled(
    addresses.map((address) => gradeToken(options.client, address, startedAt)),
  );
  const entries: RatingEntry[] = [];
  for (const [index, result] of results.entries()) {
    if (result.status === 'fulfilled') {
      entries.push(result.value);
    } else {
      log('warn', 'Token skipped', { address: addresses[index], ...errorFields(result.reason) });
    }
  }
  if (entries.length === 0) {
    throw new Error(`None of the ${addresses.length} discovered tokens could be rated.`);
  }

  const { payload, sha256 } = buildPayload(asOf, entries);
  const runId = options.store.saveRun({
    startedAt: asOf,
    asOf,
    methodology: METHODOLOGY_VERSION,
    payload,
    payloadSha256: sha256,
    entries,
  });

  let signature: string | null = null;
  if (options.commit !== undefined) {
    try {
      signature = await options.commit(memoText(runId, sha256));
      options.store.recordCommitment(runId, {
        signature,
        cluster: options.cluster,
        committedAt: now().toISOString(),
      });
    } catch (error) {
      log('error', 'On-chain commit failed; the run is saved without a commitment', {
        runId,
        ...errorFields(error),
      });
    }
  }

  return {
    runId,
    rated: entries.length,
    skipped: addresses.length - entries.length,
    sha256,
    signature,
  };
}
