import { describe, expect, it } from 'vitest';

import { changeSince } from '@/features/receipts/track-record';

import { portfolioDomain, portfolioSeries } from './portfolio.ts';

const hour = (h: number) => `2026-12-13T${String(h).padStart(2, '0')}:00:00Z`;
const prices = (...values: number[]) =>
  values.map((priceUsd, index) => ({ observedAt: hour(10 + index), priceUsd }));
const posted = (h: number) => Date.parse(hour(h)) / 1000 + 1800;

describe('portfolioSeries', () => {
  it('averages the calls priced since their entry and ends on the average change', () => {
    // A enters at 11:00 ($2), B at 12:00 ($10); C is not priced past its entry yet.
    const a = { postedAt: posted(10), prices: prices(1, 2, 3, 1) };
    const b = { postedAt: posted(11), prices: prices(5, 5, 10, 15) };
    const c = { postedAt: posted(12), prices: prices(1, 1, 1, 1) };
    const series = portfolioSeries([a, b, c]);

    expect(series).toStrictEqual([
      { t: Date.parse(hour(11)), value: 0 },
      { t: Date.parse(hour(12)), value: 50 },
      { t: Date.parse(hour(13)), value: 0 },
    ]);
    // The last point, 0%, is the mean of the calls' changes: C has none yet.
    expect([a, b, c].map((call) => changeSince(call.postedAt, call.prices))).toStrictEqual([
      -50,
      50,
      undefined,
    ]);
  });

  it('has no points without a call priced since its entry', () => {
    expect(portfolioSeries([])).toStrictEqual([]);
    expect(portfolioSeries([{ postedAt: posted(12), prices: prices(1, 1, 1) }])).toStrictEqual([]);
  });

  it('charts a range that holds zero and spans at least two points', () => {
    expect(portfolioDomain([0.01, 0.02])).toStrictEqual([0, 2]);
    expect(portfolioDomain([-16, -3])).toStrictEqual([-16, 0]);
    expect(portfolioDomain([-0.5, 8.5])).toStrictEqual([-0.5, 8.5]);
  });
});
