import { changeFrom, entryPrice } from '@/features/receipts/track-record';

import type { Price } from '@/features/receipts/track-record';
import type { SeriesPoint } from '@/features/token/price-chart-data';

/**
 * An agent's calls as one portfolio with an equal stake in each: at every run, the mean change of
 * the calls priced since their entry, each at its latest price by then. It starts at 0 on the
 * first entry, and its last point is the agent's average change.
 */
export function portfolioSeries(
  calls: readonly { readonly postedAt: number; readonly prices: readonly Price[] }[],
): SeriesPoint[] {
  const positions = calls
    .map(({ postedAt, prices }) => {
      const entry = entryPrice(postedAt, prices);
      if (entry === undefined) {
        return { from: 0, marks: [] };
      }
      const from = Date.parse(entry.observedAt);
      const marks = prices
        .map((price) => ({ t: Date.parse(price.observedAt), change: changeFrom(entry, price) }))
        .filter((mark) => mark.t > from);
      return { from, marks };
    })
    .filter(({ marks }) => marks.length > 0);
  if (positions.length === 0) {
    return [];
  }
  const times = [...new Set(positions.flatMap(({ marks }) => marks.map((mark) => mark.t)))];
  // A scan per run and position: fine for hundreds of each.
  const points = times
    .toSorted((left, right) => left - right)
    .map((t) => {
      const open = positions.flatMap(({ marks }) => marks.findLast((mark) => mark.t <= t) ?? []);
      return { t, value: open.reduce((sum, mark) => sum + mark.change, 0) / open.length };
    });
  return [{ t: Math.min(...positions.map(({ from }) => from)), value: 0 }, ...points];
}

/** The portfolio's colour: green while in profit or flat, red while at a loss. */
export function trendColor(value = 0): string {
  return value >= 0 ? '#34d399' : '#f87171';
}

/** A y range that holds 0 and spans at least 2 points, so a flat portfolio looks flat. */
export function portfolioDomain(values: readonly number[]): [number, number] {
  const low = Math.min(0, ...values);
  return [low, Math.max(0, low + 2, ...values)];
}
