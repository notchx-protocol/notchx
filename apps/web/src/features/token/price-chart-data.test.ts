import { describe, expect, it } from 'vitest';

import { priceChartData } from './price-chart-data.ts';

const at = (hours: number) => new Date(Date.UTC(2026, 11, 12) + hours * 3_600_000).toISOString();

describe('priceChartData', () => {
  it('scales prices into the box and colors bands by the grade held in each run', () => {
    const data = priceChartData(
      [
        { runId: 1, observedAt: at(0), priceUsd: 1 },
        { runId: 2, observedAt: at(1), priceUsd: 0.5 },
        { runId: 3, observedAt: at(2), priceUsd: 2 },
      ],
      [
        { runId: 2, asOf: at(1), grade: 'BB', score: 55 },
        { runId: 1, asOf: at(0), grade: 'A', score: 72 },
      ],
      100,
      50,
    );

    expect(data?.bands).toStrictEqual([
      { x: 0, width: 50, grade: 'A' },
      { x: 50, width: 50, grade: 'BB' },
    ]);
    expect(data?.path.startsWith('M0.0,')).toBe(true);
    expect(data?.path.split(' ')).toHaveLength(3);
    expect(data?.area.endsWith(' Z')).toBe(true);
    expect(data?.changePercent).toBeCloseTo(100);
    expect(data?.worstFallPercent).toBeCloseTo(-50);
  });

  it('marks runs after the token left the universe and needs two prices', () => {
    const prices = [
      { runId: 1, observedAt: at(0), priceUsd: 1 },
      { runId: 2, observedAt: at(1), priceUsd: 1 },
    ];

    expect(priceChartData(prices, [], 100, 50)?.bands[0]?.grade).toBeNull();
    expect(priceChartData(prices.slice(0, 1), [], 100, 50)).toBeNull();
  });
});
