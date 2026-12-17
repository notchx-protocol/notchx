import type { CoingeckoClient } from '@notchx/coingecko';
import { mainPool } from '@notchx/grading';
import type { CandleTimeframe, RatingEntry, Store } from '@notchx/store';

import { errorFields, log } from '../lib/log.ts';

import { NETWORK } from './grade.ts';

/** What one request asks for per length: a week of hours, or a day of 5 minutes. */
const LENGTHS = {
  '1h': { query: { timeframe: 'hour', aggregate: 1, limit: 168 }, seconds: 3600 },
  '5m': { query: { timeframe: 'minute', aggregate: 5, limit: 300 }, seconds: 300 },
} as const;

/**
 * Records closed candles of each token's main pool: hourly ones for every token rated in the run
 * and every open call, and 5-minute ones for the open calls. One request per token and length;
 * a failure skips that token only. Returns the requests that were recorded.
 */
export async function recordCandles(
  { client, store, now }: { client: CoingeckoClient; store: Store; now: Date },
  rated: readonly RatingEntry[],
  called: readonly string[],
): Promise<number> {
  const pools = new Map(
    rated.flatMap(({ token, market }) =>
      market.mainPoolAddress === null ? [] : [[token.address, market.mainPoolAddress] as const],
    ),
  );
  const calls = new Set(called);
  const until = Math.floor(now.getTime() / 1000);
  let recorded = 0;
  // Sequential on purpose, to stay under the rate limit.
  /* eslint-disable no-await-in-loop */
  const addresses = new Set([...pools.keys(), ...calls]);
  for (const address of addresses) {
    try {
      const pool =
        pools.get(address) ??
        mainPool(address, await client.getTokenPools(NETWORK, address))?.address;
      if (pool === undefined) {
        continue;
      }
      const lengths: CandleTimeframe[] = calls.has(address) ? ['1h', '5m'] : ['1h'];
      for (const length of lengths) {
        const { query, seconds } = LENGTHS[length];
        const candles = await client.getPoolOhlcv(NETWORK, pool, query);
        // The current candle is still open, and its numbers change until it closes.
        const closed = candles.filter((candle) => candle.timestamp + seconds <= until);
        store.recordCandles(address, length, pool, closed);
        recorded += 1;
      }
    } catch (error) {
      log('warn', 'Could not record candles', { address, ...errorFields(error) });
    }
  }
  /* eslint-enable no-await-in-loop */
  return recorded;
}
