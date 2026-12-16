import { scoreSeason } from './score.ts';

import type { ScoreInput } from './score.ts';

/** One entry's average through a season, and when it made each call that counts. */
export interface RaceSeries {
  readonly player: string;
  /** Unix seconds and the mean change in percent points; 0 until a call is priced. */
  readonly points: readonly { readonly at: number; readonly average: number }[];
  /** Unix seconds of each counted call. */
  readonly calls: readonly number[];
}

const seconds = (iso: string) => Math.floor(Date.parse(iso) / 1000);

/**
 * The season scored again as it stood at each of `times` (unix seconds, such as NotchX's hourly
 * runs), from only the receipts posted and the prices recorded by then: how each entry's average
 * moved. Every entry starts at 0 when the season starts, and the point at a run equals the
 * standings NotchX scored then.
 */
export function seasonRace(input: ScoreInput, times: readonly number[]): RaceSeries[] {
  const { startsAt, endsAt } = input.season;
  const moments = [...new Set(times)]
    .filter((at) => at > startsAt && at <= endsAt)
    .toSorted((left, right) => left - right);
  const prices = [...input.prices].map(
    ([mint, observed]) =>
      [mint, observed.map((price) => ({ ...price, at: seconds(price.observedAt) }))] as const,
  );
  const points = new Map(
    input.entries.map(({ player }) => [player, [{ at: startsAt, average: 0 }]]),
  );
  for (const at of moments) {
    const { standings } = scoreSeason({
      ...input,
      receipts: input.receipts.filter((receipt) => receipt.postedAt <= at),
      prices: new Map(
        prices.map(([mint, observed]) => [mint, observed.filter((price) => price.at <= at)]),
      ),
    });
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
