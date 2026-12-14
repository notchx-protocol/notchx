import { describe, expect, it } from 'vitest';

import { AS_OF, flatCandles, pool, token } from '../test/builders.ts';

import { rateToken } from './rate.ts';

import type { RatingInput } from './rate.ts';

function input(overrides: Partial<RatingInput> = {}): RatingInput {
  return { token: token(), pools: [pool()], candles: flatCandles(30), asOf: AS_OF, ...overrides };
}

describe('rateToken', () => {
  it('rates a deep, calm, well-distributed token AAA', () => {
    expect(rateToken(input())).toMatchObject({
      grade: 'AAA',
      score: 100,
      caps: [],
      flags: [],
    });
  });

  it.each([
    ['honeypot', input({ token: token({ honeypot: 'yes' }) }), 'D'],
    ['no_market', input({ pools: [] }), 'D'],
    ['freeze_authority_active', input({ token: token({ freezeAuthority: 'active' }) }), 'CCC'],
    ['thin_liquidity', input({ pools: [pool({ reserveUsd: 9000 })] }), 'CCC'],
    ['freeze_authority_active', input({ token: token({ freezeAuthority: 'unknown' }) }), 'CCC'],
    ['mint_authority_active', input({ token: token({ mintAuthority: 'active' }) }), 'B'],
    ['mint_authority_active', input({ token: token({ mintAuthority: 'unknown' }) }), 'B'],
    ['short_price_history', input({ candles: flatCandles(3) }), 'BB'],
  ])('caps %s at %s', (capId, capped, maxGrade) => {
    const rating = rateToken(capped);

    expect(rating.caps.map((cap) => cap.id)).toContain(capId);
    expect(rating.grade).toBe(maxGrade);
  });

  it('keeps the score grade when it is already below the cap', () => {
    const rating = rateToken(
      input({
        token: token({ mintAuthority: 'active', top10HolderPercent: 90, holderCount: 50 }),
        pools: [
          pool({
            reserveUsd: 20_000,
            transactions24h: { buys: 5, sells: 5, buyers: 5, sellers: 5 },
          }),
        ],
        candles: flatCandles(3),
      }),
    );

    expect(rating.scoreGrade).toBe(rating.grade);
    expect(rating).toMatchObject({ score: 15, grade: 'C' });
  });

  it('is deterministic', () => {
    expect(rateToken(input())).toStrictEqual(rateToken(input()));
  });
});
