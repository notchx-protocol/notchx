import { TOKENS_PER_REQUEST } from '@notchx/coingecko';
import type { CoingeckoClient, TokenPrice } from '@notchx/coingecko';
import { METHODOLOGY_VERSION } from '@notchx/grading';
import type { PriceQuote, RatingEntry, Store } from '@notchx/store';

import { errorFields, log } from '../lib/log.ts';

import { recordCandles } from './candles.ts';
import { discoverTokens } from './discover.ts';
import { gradeToken, NETWORK } from './grade.ts';
import { buildPayload, memoText } from './payload.ts';

import type { Attester } from '../solana/attest.ts';
import type { Committer } from '../solana/commit.ts';

export interface RunOptions {
  readonly client: CoingeckoClient;
  readonly store: Store;
  readonly tokenLimit: number;
  readonly cluster: string;
  /** Without a committer the run is saved but not committed on Solana. */
  readonly commit: Committer | undefined;
  /** Without an attester, grades are not published as attestations. */
  readonly attest: Attester | undefined;
  readonly now?: () => Date;
  /** Tokens open league calls hold, whose 5-minute candles are recorded too. */
  readonly called?: (() => readonly string[]) | undefined;
}

export interface RunSummary {
  readonly runId: number;
  readonly rated: number;
  readonly skipped: number;
  /** Tokens rated in earlier runs but not this one, whose price was still recorded. */
  readonly observed: number;
  /** Candle requests recorded: one per token and candle length. */
  readonly candles: number;
  readonly sha256: string;
  readonly signature: string | null;
  /** Grades published as attestations, or null when attestations are off or failed. */
  readonly attested: number | null;
}

/**
 * Records the price of every earlier-rated token missing from this run, so the track record
 * follows tokens after they leave the universe. A failure here never fails the run.
 */
async function observeOthers(
  options: RunOptions,
  runId: number,
  asOf: string,
  rated: ReadonlySet<string>,
): Promise<number> {
  const others = options.store.ratedAddresses().filter((address) => !rated.has(address));
  let observed = 0;
  // Batch by batch, so one failed request loses only its own tokens' prices for this run.
  for (let start = 0; start < others.length; start += TOKENS_PER_REQUEST) {
    const batch = new Set(others.slice(start, start + TOKENS_PER_REQUEST));
    try {
      // eslint-disable-next-line no-await-in-loop -- sequential on purpose, to stay under the rate limit.
      const quotes = await options.client.getTokenPrices(NETWORK, [...batch]);
      const usable = quotes.filter(
        (quote): quote is TokenPrice & PriceQuote =>
          quote.priceUsd !== null && batch.has(quote.address),
      );
      options.store.recordPrices(runId, asOf, usable);
      options.store.recordLogos(quotes.filter((quote) => batch.has(quote.address)));
      observed += usable.length;
    } catch (error) {
      log('warn', 'Could not price tokens outside the run', {
        runId,
        tokens: batch.size,
        ...errorFields(error),
      });
    }
  }
  return observed;
}

/** Publishes the run's grades as attestations. A failure here never fails the run. */
async function attestGrades(
  options: RunOptions,
  run: { runId: number; asOf: string; sha256: string },
  entries: readonly RatingEntry[],
): Promise<number | null> {
  if (options.attest === undefined) {
    return null;
  }
  try {
    const result = await options.attest(
      { ...run, methodology: METHODOLOGY_VERSION },
      entries.map(({ token, rating }) => ({
        address: token.address,
        grade: rating.grade,
        score: rating.score,
      })),
    );
    options.store.replaceAttestations(run.runId, { cluster: options.cluster, ...result });
    return result.attested.length;
  } catch (error) {
    log('warn', 'Could not publish attestations', { runId: run.runId, ...errorFields(error) });
    return null;
  }
}

/** Discovers, grades and saves one run, then commits its payload hash on Solana. */
export async function runRating(options: RunOptions): Promise<RunSummary> {
  const now = options.now ?? (() => new Date());
  const startedAt = now();
  const asOf = startedAt.toISOString();
  const addresses = await discoverTokens(options.client, options.tokenLimit);

  // ponytail: grades every token at once; fine while ENGINE_TOKEN_LIMIT keeps a run under the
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
  const observed = await observeOthers(
    options,
    runId,
    asOf,
    new Set(entries.map(({ token }) => token.address)),
  );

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

  const attested = await attestGrades(options, { runId, asOf, sha256 }, entries);
  // Last: the minute that graded the tokens has used most of the plan's calls a minute.
  const candles = await recordCandles(
    { client: options.client, store: options.store, now: startedAt },
    entries,
    options.called?.() ?? [],
  );

  return {
    runId,
    attested,
    rated: entries.length,
    skipped: addresses.length - entries.length,
    observed,
    candles,
    sha256,
    signature,
  };
}
