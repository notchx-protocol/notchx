import { describe, expect, it } from 'vitest';

import { MAX_STAKE, MIN_STAKE } from '@notchx/programs';

import { seedStakes } from './seed.ts';

const SOL = 1_000_000_000n;

describe('seedStakes', () => {
  it('puts the most on the leader and the least on the last place', () => {
    const stakes = seedStakes(['a', 'b', 'c', 'd', 'e', 'f'], (3n * SOL) / 2n);

    expect(stakes.map(({ stake }) => Number(stake) / 1e9)).toStrictEqual([
      0.45, 0.33, 0.255, 0.195, 0.15, 0.12,
    ]);
    expect(stakes.map(({ player }) => player)).toStrictEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });

  it('keeps every stake within the program limits', () => {
    expect(seedStakes(['a', 'b'], 10n * SOL).map(({ stake }) => stake)).toStrictEqual([
      MAX_STAKE,
      MAX_STAKE,
    ]);
    expect(seedStakes(['a', 'b', 'c'], SOL / 100n).at(-1)?.stake).toBe(MIN_STAKE);
    expect(seedStakes([], SOL)).toStrictEqual([]);
  });
});
