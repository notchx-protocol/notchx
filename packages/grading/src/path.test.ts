import { describe, expect, it } from 'vitest';

import { AS_OF, flatCandles, pool, token } from '../test/builders.ts';

import { gradePath } from './path.ts';
import { rateToken } from './rate.ts';

import type { RatingInput } from './rate.ts';

function input(overrides: Partial<RatingInput> = {}): RatingInput {
  return { token: token(), pools: [pool()], candles: flatCandles(30), asOf: AS_OF, ...overrides };
}

const AAA = rateToken(input());
const SHORT_HISTORY = rateToken(input({ candles: flatCandles(3) }));
const THIN = rateToken(input({ pools: [pool({ reserveUsd: 9000 })] }));

const shallow = input({
  token: token({ top10HolderPercent: 60, holderCount: 2000 }),
  pools: [pool({ reserveUsd: 200_000 })],
});

describe('gradePath', () => {
  it('has nowhere to go at AAA', () => {
    expect(gradePath(AAA)).toStrictEqual({
      fixes: [],
      fixed: { score: 100, grade: 'AAA' },
      next: null,
      waitDays: 0,
    });
  });

  it('lifts authority caps and the developer penalty, in that order', () => {
    const rating = rateToken(
      input({
        token: token({
          freezeAuthority: 'active',
          mintAuthority: 'active',
          developerHoldingPercent: 20,
        }),
      }),
    );

    expect(rating.grade).toBe('CCC');
    expect(gradePath(rating)).toMatchObject({
      fixes: [
        { id: 'revoke_freeze_authority', points: 3.8, lifts: 'freeze_authority_active' },
        { id: 'revoke_mint_authority', points: 7.5, lifts: 'mint_authority_active' },
        { id: 'reduce_developer_holding', points: 3.8, lifts: null },
      ],
      fixed: { grade: 'AAA' },
    });
  });

  it('counts an unreported developer holding as a penalty no fix lifts', () => {
    const rating = rateToken(
      input({ token: token({ freezeAuthority: 'active', developerHoldingPercent: null }) }),
    );
    const path = gradePath(rating);

    expect(path.fixes).toStrictEqual([
      { id: 'revoke_freeze_authority', points: 7.5, lifts: 'freeze_authority_active' },
    ]);
    const unreported = input({ token: token({ developerHoldingPercent: null }) });

    expect(path.fixed.score).toBeCloseTo(96.3);
    expect(rateToken(unreported).score).toBeCloseTo(path.fixed.score);
  });

  it('names liquidity that reaches the next notch when added', () => {
    const rating = rateToken(shallow);
    const path = gradePath(rating);
    const reserveUsd = path.next?.reserveUsd ?? 0;

    expect(path.next?.reserveUsd).not.toBeNull();
    expect(path.next?.grade).not.toBe(rating.grade);
    expect(rateToken({ ...shallow, pools: [pool({ reserveUsd })] }).grade).toBe(path.next?.grade);
  });

  it('names a top-10 share that reaches the next notch', () => {
    const rating = rateToken(shallow);
    const path = gradePath(rating);
    const top10HolderPercent = path.next?.top10HolderPercent ?? 0;

    expect(path.next?.top10HolderPercent).not.toBeNull();
    expect(top10HolderPercent).toBeLessThan(60);
    expect(
      rateToken({ ...shallow, token: token({ top10HolderPercent, holderCount: 2000 }) }).grade,
    ).toBe(path.next?.grade);
  });

  it('lifts thin liquidity with liquidity only', () => {
    const path = gradePath(THIN);

    expect(path.next?.top10HolderPercent).toBeNull();
    expect(path.next?.reserveUsd).toBeGreaterThanOrEqual(10_000);
  });

  it('waits for price history when no lever lifts the cap', () => {
    expect(gradePath(SHORT_HISTORY)).toStrictEqual({
      fixes: [],
      fixed: { score: 80, grade: 'BB' },
      next: { grade: 'BBB', reserveUsd: null, top10HolderPercent: null },
      waitDays: 4,
    });
  });
});
