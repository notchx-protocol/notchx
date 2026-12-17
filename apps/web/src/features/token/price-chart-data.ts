import type { PricePoint } from '@/lib/api';

export interface SeriesPoint {
  /** Epoch milliseconds. */
  readonly t: number;
  readonly value: number;
  /** When the point is a candle, `value` is its close and the y range covers its wicks. */
  readonly candle?: { readonly open: number; readonly high: number; readonly low: number };
}

export interface ChartGeometry {
  /** A smooth line through every point, in a `width` × `height` box. */
  readonly line: string;
  /** The line closed along the bottom edge, for the area fill. */
  readonly area: string;
  readonly points: readonly { readonly x: number; readonly y: number }[];
  /** Gridlines from the bottom up; the domain runs from the first to the last. */
  readonly yTicks: readonly { readonly y: number; readonly value: number }[];
  readonly xTicks: readonly { readonly x: number; readonly t: number }[];
  /** Milliseconds between x ticks: under a day labels show the time, else the date. */
  readonly xStep: number;
  readonly average: { readonly y: number; readonly value: number };
  /** One per candle point, in the box's units; empty for a plain series. */
  readonly candles: readonly {
    readonly x: number;
    readonly open: number;
    readonly close: number;
    readonly high: number;
    readonly low: number;
    readonly isUp: boolean;
  }[];
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const TIME_STEPS = [HOUR, 2 * HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY, 14 * DAY];

/** 1, 2, 2.5 or 5 times a power of ten, the first at least `raw`. */
function niceStep(raw: number): number {
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const nice = [1, 2, 2.5, 5, 10].find((factor) => factor * magnitude >= raw) ?? 10;
  return nice * magnitude;
}

/** About four even intervals covering low to high, on round numbers. */
export function niceTicks(low: number, high: number): number[] {
  const span = high - low || Math.abs(high) * 0.02 || 1;
  const step = niceStep(span / 4);
  const start = Math.floor((high === low ? low - span / 2 : low) / step) * step;
  const end = Math.ceil((high === low ? high + span / 2 : high) / step) * step;
  const count = Math.round((end - start) / step);
  return Array.from({ length: count + 1 }, (_, index) =>
    Number((start + index * step).toPrecision(12)),
  );
}

const f = (value: number) => value.toFixed(1);

/** Cubic segments that never overshoot the data (Fritsch–Carlson monotone interpolation). */
export function monotonePath(
  points: readonly { readonly x: number; readonly y: number }[],
): string {
  const at = (index: number) => points[index] ?? { x: 0, y: 0 };
  const slopes = points.slice(0, -1).map((point, index) => {
    const next = at(index + 1);
    return next.x === point.x ? 0 : (next.y - point.y) / (next.x - point.x);
  });
  const tangents = points.map((_, index) => {
    const before = slopes[index - 1];
    const after = slopes[index];
    if (before === undefined) return after ?? 0;
    if (after === undefined) return before;
    return before * after <= 0 ? 0 : (before + after) / 2;
  });
  for (const [index, slope] of slopes.entries()) {
    if (slope === 0) {
      tangents[index] = 0;
      tangents[index + 1] = 0;
      continue;
    }
    const a = (tangents[index] ?? 0) / slope;
    const b = (tangents[index + 1] ?? 0) / slope;
    const h = a * a + b * b;
    if (h <= 9) {
      continue;
    }
    const scale = 3 / Math.sqrt(h);
    tangents[index] = scale * a * slope;
    tangents[index + 1] = scale * b * slope;
  }
  return points
    .map((point, index) => {
      if (index === 0) return `M${f(point.x)},${f(point.y)}`;
      const previous = at(index - 1);
      const third = (point.x - previous.x) / 3;
      const c1y = previous.y + (tangents[index - 1] ?? 0) * third;
      const c2y = point.y - (tangents[index] ?? 0) * third;
      return `C${f(previous.x + third)},${f(c1y)} ${f(point.x - third)},${f(c2y)} ${f(point.x)},${f(point.y)}`;
    })
    .join(' ');
}

/**
 * Geometry for a series drawn as in Morpho's charts. Null below two points.
 * `domain` fixes the y range (a score runs 0 to 100); otherwise round ticks cover the data.
 */
export function chartGeometry(
  series: readonly SeriesPoint[],
  width: number,
  height: number,
  domain?: readonly [number, number],
): ChartGeometry | null {
  const first = series[0];
  const last = series.at(-1);
  if (first === undefined || last === undefined || series.length < 2) {
    return null;
  }
  const values = series.map((point) => point.value);
  const lows = series.map(({ value, candle }) => candle?.low ?? value);
  const highs = series.map(({ value, candle }) => candle?.high ?? value);
  const ticks = domain === undefined ? niceTicks(Math.min(...lows), Math.max(...highs)) : [];
  const [bottom, top] = domain ?? [ticks[0] ?? 0, ticks.at(-1) ?? 1];
  const yTickValues = domain === undefined ? ticks : niceTicks(bottom, top);
  const span = Math.max(1, last.t - first.t);
  // Candles keep half a candle clear of each edge, so the first and last are whole.
  const inset = series.some((point) => point.candle !== undefined) ? width / series.length / 2 : 0;
  const x = (t: number) => inset + ((t - first.t) / span) * (width - 2 * inset);
  const y = (value: number) => height - ((value - bottom) / (top - bottom || 1)) * height;

  const points = series.map((point) => ({ x: x(point.t), y: y(point.value) }));
  const line = monotonePath(points);
  const xStep = TIME_STEPS.find((step) => span / step <= 6) ?? 30 * DAY;
  const xTicks: { x: number; t: number }[] = [];
  for (let t = Math.ceil(first.t / xStep) * xStep; t <= last.t; t += xStep) {
    xTicks.push({ x: x(t), t });
  }
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;

  return {
    line,
    area: `${line} L${String(width)},${String(height)} L0,${String(height)} Z`,
    points,
    yTicks: yTickValues.map((value) => ({ y: y(value), value })),
    xTicks,
    xStep,
    average: { y: y(mean), value: mean },
    candles: series
      .filter((point) => point.candle !== undefined)
      .map(({ t, value, candle = { open: value, high: value, low: value } }) => ({
        x: x(t),
        open: y(candle.open),
        close: y(value),
        high: y(candle.high),
        low: y(candle.low),
        isUp: value >= candle.open,
      })),
  };
}

/** Price change since the first observation and the deepest fall below it, in percent. */
export function priceSummary(prices: readonly PricePoint[]): {
  readonly changePercent: number;
  readonly worstFallPercent: number;
} | null {
  const first = prices[0];
  const last = prices.at(-1);
  if (first === undefined || last === undefined || prices.length < 2 || first.priceUsd <= 0) {
    return null;
  }
  const low = Math.min(...prices.map((point) => point.priceUsd));
  return {
    changePercent: (last.priceUsd / first.priceUsd - 1) * 100,
    worstFallPercent: Math.min(0, (low / first.priceUsd - 1) * 100),
  };
}
