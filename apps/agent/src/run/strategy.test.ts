import { describe, expect, it } from 'vitest';

import { rankCandidates } from './strategy.ts';

import type { RatedToken } from '../clients/api.ts';

function token(
  address: string,
  grade: RatedToken['grade'],
  change: number | null,
  score = 70,
): RatedToken {
  const market = { priceUsd: 1, priceChangePercent24h: change, reserveUsd: 1, volumeUsd24h: 1 };
  return { address, symbol: address, grade, score, runId: 1, market };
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

    const ranked = rankCandidates(ratings, { minimum: 'BBB', called: new Set(['called']) });

    expect(ranked.map(({ address }) => address)).toStrictEqual(['up', 'flat', 'unknown']);
  });

  it('breaks ties by score and drops tokens without a price', () => {
    const unpriced = {
      ...token('unpriced', 'AAA', 5),
      market: { ...token('x', 'AAA', 5).market, priceUsd: null },
    };
    const ranked = rankCandidates(
      [token('low', 'A', 5, 60), token('high', 'A', 5, 80), token('none', 'A', null, 90), unpriced],
      { minimum: 'A', called: new Set() },
    );

    expect(ranked.map(({ address }) => address)).toStrictEqual(['high', 'low', 'none']);
  });
});
