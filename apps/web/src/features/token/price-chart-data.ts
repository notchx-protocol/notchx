import type { Grade } from '@notchx/grading';

import type { HistoryPoint, PricePoint } from '@/lib/api';

export interface PriceBand {
  readonly x: number;
  readonly width: number;
  /** The grade the token held in that run, or null after it left the universe. */
  readonly grade: Grade | null;
}

export interface PriceChartData {
  readonly path: string;
  /** The line closed along the bottom edge, for the area fill. */
  readonly area: string;
  readonly bands: readonly PriceBand[];
  readonly first: PricePoint;
  readonly last: PricePoint;
  readonly low: number;
  readonly high: number;
  readonly changePercent: number;
  /** Deepest fall below the first price, in percent; 0 if it never fell. */
  readonly worstFallPercent: number;
}

/**
 * Geometry for a price line over grade bands, in a `width` × `height` box. Null below two prices.
 * Each band runs from one observation to the next and takes the grade of the first.
 */
export function priceChartData(
  prices: readonly PricePoint[],
  history: readonly HistoryPoint[],
  width: number,
  height: number,
): PriceChartData | null {
  const first = prices[0];
  const last = prices.at(-1);
  if (first === undefined || last === undefined || prices.length < 2) {
    return null;
  }
  const start = Date.parse(first.observedAt);
  const span = Math.max(1, Date.parse(last.observedAt) - start);
  const values = prices.map((point) => point.priceUsd);
  const low = Math.min(...values);
  const high = Math.max(...values);
  // A flat line sits in the middle instead of dividing by zero.
  const padding = high === low ? Math.abs(high) * 0.01 || 1 : (high - low) * 0.08;
  const bottom = low - padding;
  const range = high + padding - bottom;
  const x = (point: PricePoint) => ((Date.parse(point.observedAt) - start) / span) * width;
  const y = (point: PricePoint) => height - ((point.priceUsd - bottom) / range) * height;
  const gradeByRun = new Map(history.map((point) => [point.runId, point.grade]));

  const bands = prices.slice(0, -1).map((point, index) => {
    const next = prices[index + 1] ?? point;
    return { x: x(point), width: x(next) - x(point), grade: gradeByRun.get(point.runId) ?? null };
  });
  const path = prices
    .map(
      (point, index) => `${index === 0 ? 'M' : 'L'}${x(point).toFixed(1)},${y(point).toFixed(1)}`,
    )
    .join(' ');

  return {
    path,
    area: `${path} L${String(width)},${String(height)} L0,${String(height)} Z`,
    bands,
    first,
    last,
    low,
    high,
    changePercent: (last.priceUsd / first.priceUsd - 1) * 100,
    worstFallPercent: Math.min(0, (low / first.priceUsd - 1) * 100),
  };
}
