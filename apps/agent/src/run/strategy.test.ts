import { describe, expect, it } from 'vitest';

import { rankCandidates } from './strategy.ts';

import type { RatedToken } from '../clients/api.ts';
import type { Strategy } from './strategy.ts';

function token(
  address: string,
  grade: RatedToken['grade'],
  change: number | null,
  { score = 70, ...market }: Partial<RatedToken['market']> & { score?: number } = {},
): RatedToken {
  return {
    address,
    symbol: address,
    grade,
    score,
    runId: 1,
    market: {
      priceUsd: 1,
      priceChangePercent24h: change,
      fdvUsd: null,
      reserveUsd: 1,
      volumeUsd24h: 1,
      ...market,
    },
  };
}

describe('rankCandidates', () => {
  it('keeps tokens at or above the minimum that were not called, strongest move first', () => {
    const ratings = [
      token('flat', 'AA', 0),
      token('risky', 'CCC', 90),
      token('called', 'AAA', 50),
      token('up', 'A', 12),
      token('unknown', 'BBB', null),
    ];

    const ranked = rankCandidates(ratings, {
      strategy: 'momentum',
      minimum: 'BBB',
      called: new Set(['called']),
    });

    expect(ranked.map(({ address }) => address)).toStrictEqual(['up', 'flat', 'unknown']);
  });

  it('breaks ties by score and drops tokens without a price', () => {
    const ranked = rankCandidates(
      [
        token('low', 'A', 5, { score: 60 }),
        token('high', 'A', 5, { score: 80 }),
        token('none', 'A', null, { score: 90 }),
        token('unpriced', 'AAA', 5, { priceUsd: null }),
      ],
      { strategy: 'momentum', minimum: 'A', called: new Set() },
    );

    expect(ranked.map(({ address }) => address)).toStrictEqual(['high', 'low', 'none']);
  });

  // Turnover is volume over liquidity: d trades 20x (wash-trading territory), e sits in a thin pool.
  const field = [
    token('a', 'A', 40, { score: 60, volumeUsd24h: 1e5, reserveUsd: 1e5, fdvUsd: 5e6 }),
    token('b', 'A', -30, { score: 70, volumeUsd24h: 5e5, reserveUsd: 1e5, fdvUsd: 2e5 }),
    token('c', 'A', 2, { score: 90, volumeUsd24h: 1e4, reserveUsd: 1e6, fdvUsd: 5e7 }),
    token('d', 'A', -5, { score: 80, volumeUsd24h: 2e6, reserveUsd: 1e5, fdvUsd: 1e5 }),
    token('e', 'A', 10, { score: 65, volumeUsd24h: 3e5, reserveUsd: 5e3, fdvUsd: 5e4 }),
    token('blank', 'A', null, { score: 50, volumeUsd24h: null, reserveUsd: null }),
  ];
  const expected: Record<Strategy, string[]> = {
    momentum: ['a', 'e', 'c', 'd', 'b', 'blank'],
    dip: ['b', 'd', 'c', 'e', 'a', 'blank'],
    quality: ['c', 'd', 'b', 'e', 'a', 'blank'],
    flow: ['b', 'a', 'c', 'd', 'e', 'blank'],
    steady: ['c', 'd', 'e', 'b', 'a', 'blank'],
    smallcap: ['d', 'b', 'a', 'c', 'e', 'blank'],
  };

  it.each(Object.entries(expected) as [Strategy, string[]][])(
    'orders %s picks, missing figures last',
    (strategy, order) => {
      const ranked = rankCandidates(field, { strategy, minimum: 'A', called: new Set() });

      expect(ranked.map(({ address }) => address)).toStrictEqual(order);
    },
  );
});
