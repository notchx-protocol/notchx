import { describe, expect, it } from 'vitest';

import { chartGeometry, niceTicks, priceSummary } from './price-chart-data.ts';

const HOUR = 3_600_000;
const start = Date.UTC(2026, 11, 12);
const at = (hours: number) => new Date(start + hours * HOUR).toISOString();

describe('niceTicks', () => {
  it('covers the data with round steps', () => {
    expect(niceTicks(0.52, 1.93)).toStrictEqual([0.5, 1, 1.5, 2]);
    expect(niceTicks(0.001389, 0.001461)).toStrictEqual([
      0.00138, 0.0014, 0.00142, 0.00144, 0.00146, 0.00148,
    ]);
  });

  it('opens a flat series around its value', () => {
    expect(niceTicks(5, 5).length).toBeGreaterThan(1);
  });
});

describe('chartGeometry', () => {
  const series = [
    { t: start, value: 1 },
    { t: start + HOUR, value: 0.5 },
    { t: start + 2 * HOUR, value: 2 },
  ];

  it('scales points into the box on round gridlines', () => {
    const geometry = chartGeometry(series, 100, 50);

    expect(geometry?.points.map((point) => point.x)).toStrictEqual([0, 50, 100]);
    expect(geometry?.points.map((point) => Math.round(point.y))).toStrictEqual([33, 50, 0]);
    expect(geometry?.yTicks.map((tick) => tick.value)).toStrictEqual([0.5, 1, 1.5, 2]);
    expect(geometry?.line.startsWith('M0.0,33.3 C')).toBe(true);
    expect(geometry?.area.endsWith('L100,50 L0,50 Z')).toBe(true);
    expect(geometry?.average.value).toBeCloseTo(7 / 6);
  });

  it('puts time ticks on whole hours and honors a fixed domain', () => {
    const geometry = chartGeometry(series, 100, 50, [0, 100]);

    expect(geometry?.xStep).toBe(HOUR);
    expect(geometry?.xTicks.map((tick) => tick.x)).toStrictEqual([0, 50, 100]);
    expect(geometry?.yTicks.map((tick) => tick.value)).toStrictEqual([0, 25, 50, 75, 100]);
    expect(geometry?.points[2]?.y).toBeCloseTo(49);
  });

  it('needs two points', () => {
    expect(chartGeometry(series.slice(0, 1), 100, 50)).toBeNull();
  });

  it('covers candle wicks and marks each candle up or down', () => {
    const geometry = chartGeometry(
      [
        { t: start, value: 1.5, candle: { open: 1, high: 2, low: 0.5 } },
        { t: start + HOUR, value: 1, candle: { open: 1.5, high: 1.5, low: 1 } },
      ],
      100,
      50,
    );

    expect(geometry?.yTicks.map((tick) => tick.value)).toStrictEqual([0.5, 1, 1.5, 2]);
    // Rounded to tenths of a unit: the scale divides by thirds.
    expect(
      geometry?.candles.map(({ x, open, close, high, low, isUp }) => [
        ...[x, open, close, high, low].map((value) => Math.round(value * 10) / 10),
        isUp,
      ]),
    ).toStrictEqual([
      [25, 33.3, 16.7, 0, 50, true],
      [75, 16.7, 33.3, 16.7, 33.3, false],
    ]);
    expect(chartGeometry(series, 100, 50)?.candles).toStrictEqual([]);
  });
});

describe('priceSummary', () => {
  it('reports the change and the worst fall since the first price', () => {
    const summary = priceSummary([
      { runId: 1, observedAt: at(0), priceUsd: 1 },
      { runId: 2, observedAt: at(1), priceUsd: 0.5 },
      { runId: 3, observedAt: at(2), priceUsd: 2 },
    ]);

    expect(summary?.changePercent).toBeCloseTo(100);
    expect(summary?.worstFallPercent).toBeCloseTo(-50);
  });
});
