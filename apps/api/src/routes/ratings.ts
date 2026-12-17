import { Hono } from 'hono';

import type { Store } from '@notchx/store';

import { META } from '../http/meta.ts';
import { addressSchema } from '../http/parameters.ts';
import { untilChanged } from '../http/until-changed.ts';
import { attestationOf } from '../presenters/attestation.ts';
import { runSummary } from '../presenters/run.ts';

import type { ApiDependencies } from '../dependencies.ts';

/** Enough rating history for a token page chart: three weeks of hourly runs. */
const HISTORY_LIMIT = 500;
/** Hourly candles for the same chart: three weeks, in seconds. */
const CANDLE_SPAN = 21 * 86_400;

/** A token's hourly candles over the chart's span, without the pool each came from. */
function chartCandles(store: Store, address: string) {
  const from = Math.floor(Date.now() / 1000) - CANDLE_SPAN;
  return store
    .candles(address, '1h', from)
    .map(({ startAt, open, high, low, close, volumeUsd }) => ({
      startAt,
      open,
      high,
      low,
      close,
      volumeUsd,
    }));
}

/** `/v1/ratings`: the latest run's grades, and one token's rating with its history. */
export function ratingsRoutes({ store }: ApiDependencies): Hono {
  const latest = untilChanged(store, () => {
    const run = store.latestRun();
    return { run: run === undefined ? null : runSummary(run), ratings: store.latestRatings() };
  });
  const routes = new Hono();

  routes.get('/', (c) => c.json({ meta: META, ...latest() }));

  routes.get('/:address', (c) => {
    const address = addressSchema.safeParse(c.req.param('address'));
    if (!address.success) {
      return c.json({ error: 'invalid_address' }, 400);
    }
    const history = store.tokenHistory(address.data, HISTORY_LIMIT);
    const [latest] = history;
    const oldest = history.at(-1);
    if (latest === undefined || oldest === undefined) {
      return c.json({ error: 'not_rated' }, 404);
    }
    const run = store.getRun(latest.runId);
    return c.json({
      meta: META,
      // A token that left the universe keeps its history, but its last grade is no longer current.
      current: latest.runId === store.latestRun()?.id,
      rating: latest,
      run: run === undefined ? null : runSummary(run),
      history: history.map(({ runId, asOf, grade, score }) => ({ runId, asOf, grade, score })),
      attestation: attestationOf(store, address.data),
      // Prices keep coming after a token leaves the universe; the chart shows both.
      prices: store
        .tokenPrices(address.data, oldest.runId)
        .map(({ runId, observedAt, priceUsd }) => ({ runId, observedAt, priceUsd })),
      // The main pool's hourly candles, as NotchX recorded them.
      candles: chartCandles(store, address.data),
    });
  });

  return routes;
}
