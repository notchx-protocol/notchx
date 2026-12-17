import { LEAGUE_RULES, percentChange, isScoredByCandles, scoreSeason } from './score.ts';

import type { PricePoint, ScoredCall, ScoreInput } from './score.ts';

/** One entry's score through a season, and when it made each call that counts. */
export interface RaceSeries {
  readonly player: string;
  /** Unix seconds and the score in percent points; 0 until a call is priced. */
  readonly points: readonly { readonly at: number; readonly average: number }[];
  /** Unix seconds of each counted call. */
  readonly calls: readonly number[];
}

/** One scored call and how its change moved, from 0 at its entry until it left. */
export interface CallPath extends ScoredCall {
  /** Unix seconds and the change in percent points, at each price NotchX recorded. */
  readonly points: readonly { readonly at: number; readonly change: number }[];
}

const seconds = (iso: string) => Math.floor(Date.parse(iso) / 1000);

/** The season as it stood at `at`: only the receipts posted and the prices recorded by then. */
function asOf(input: ScoreInput, at: number): ScoreInput {
  return {
    ...input,
    receipts: input.receipts.filter((receipt) => receipt.postedAt <= at),
    prices: new Map(
      [...input.prices].map(([mint, observed]) => [
        mint,
        observed.filter((price) => seconds(price.observedAt) <= at),
      ]),
    ),
    ...(input.candles !== undefined && {
      candles: new Map(
        [...input.candles].map(([mint, recorded]) => [
          mint,
          recorded.filter((candle) => candle.startAt + LEAGUE_RULES.candleSeconds <= at),
        ]),
      ),
    }),
  };
}

/**
 * The season scored again as it stood at each of `times` (unix seconds, such as NotchX's hourly
 * runs or 5-minute candles), from only the receipts posted and the prices recorded by then: how
 * each entry's score moved. Every entry starts at 0 when the season starts, and the point at a
 * run equals the standings NotchX scored then.
 */
export function seasonRace(input: ScoreInput, times: readonly number[]): RaceSeries[] {
  const { startsAt, endsAt } = input.season;
  const moments = [...new Set(times)]
    .filter((at) => at > startsAt && at <= endsAt)
    .toSorted((left, right) => left - right);
  const points = new Map(
    input.entries.map(({ player }) => [player, [{ at: startsAt, average: 0 }]]),
  );
  for (const at of moments) {
    const { standings } = scoreSeason(asOf(input, at));
    for (const { player, average } of standings) {
      points.get(player)?.push({ at, average: average ?? 0 });
    }
  }
  const calls = new Map(
    scoreSeason(input).standings.map(({ player, calls: scored }) => [
      player,
      scored.map((call) => call.postedAt),
    ]),
  );
  return [...points].map(([player, series]) => ({
    player,
    points: series,
    calls: calls.get(player) ?? [],
  }));
}

/** The prices a call is drawn from: candle closes, timed at each close, or hourly prices. */
function drawnPrices(input: ScoreInput, mint: string): PricePoint[] {
  if (isScoredByCandles(input.season)) {
    return (input.candles?.get(mint) ?? []).map((candle) => ({
      at: candle.startAt + LEAGUE_RULES.candleSeconds,
      priceUsd: candle.close,
    }));
  }
  return (input.prices.get(mint) ?? []).map((price) => ({
    at: seconds(price.observedAt),
    priceUsd: price.priceUsd,
  }));
}

/**
 * Each call of `player` the season scores, with its change at every price from its entry on:
 * until the season ends, or until the candle that reached one of its exits, which closes the
 * path at the change it scored.
 */
export function callPaths(input: ScoreInput, player: string): CallPath[] {
  const standing = scoreSeason(input).standings.find((entry) => entry.player === player);
  return (standing?.calls ?? []).map((call) => {
    const { entry, exit } = call;
    if (entry === null || exit === null || call.change === null) {
      return { ...call, points: [] };
    }
    const hasExited = call.exitBy === 'take_profit' || call.exitBy === 'stop_loss';
    const until = hasExited ? exit.at : input.season.endsAt;
    const held = drawnPrices(input, call.mint)
      .filter((price) => price.at > entry.at && price.at <= until)
      .map((price) => ({ at: price.at, change: percentChange(entry.priceUsd, price.priceUsd) }));
    const closed = hasExited
      ? [{ at: exit.at + LEAGUE_RULES.candleSeconds, change: call.change }]
      : [];
    return { ...call, points: [{ at: entry.at, change: 0 }, ...held, ...closed] };
  });
}
