import { describe, expect, it } from 'vitest';

import { seasonSplit } from './split.ts';

const SOL = 1_000_000_000n;
const RULES = { feeBps: 1000, rakeBps: 500, backerShareBps: 2000 };

describe('seasonSplit', () => {
  it('splits the pot and the losing stakes as settle does', () => {
    const split = seasonSplit({
      ...RULES,
      pot: 3n * SOL,
      staked: 10n * SOL,
      winnerStaked: 2n * SOL,
    });
    // Prize 2.7, backers take 20% of it (0.54); losing 8, commission 5% (0.4).
    expect(split.prize).toBe(2_160_000_000n);
    expect(split.cut).toBe(700_000_000n);
    expect(split.pool).toBe(8_140_000_000n);
    expect(split.backersReturn).toBeCloseTo(5.07);
  });

  it('gives the agent the whole prize and every stake back when nobody backed the winner', () => {
    const split = seasonSplit({ ...RULES, pot: 3n * SOL, staked: 10n * SOL, winnerStaked: 0n });
    expect(split).toStrictEqual({
      prize: 2_700_000_000n,
      cut: 300_000_000n,
      pool: 0n,
      backersReturn: undefined,
    });
  });
});
