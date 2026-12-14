import { describe, expect, it } from 'vitest';

import { pool } from '../test/builders.ts';

import { qualifiedPools } from './pools.ts';

const MINT = 'Mint1111111111111111111111111111111111111111';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const OTHER = 'Other111111111111111111111111111111111111111';

describe('qualifiedPools', () => {
  it('keeps pools against SOL, USDC or USDT on either side', () => {
    const pools = [
      pool({ address: 'sol' }),
      pool({ address: 'usdc-base', baseTokenAddress: USDC, quoteTokenAddress: MINT }),
    ];

    expect(qualifiedPools(MINT, pools).map((item) => item.address)).toStrictEqual([
      'sol',
      'usdc-base',
    ]);
  });

  it('drops pools against any other token', () => {
    const pools = [
      pool({ address: 'other', quoteTokenAddress: OTHER }),
      pool({ address: 'other-base', baseTokenAddress: OTHER, quoteTokenAddress: MINT }),
    ];

    expect(qualifiedPools(MINT, pools)).toStrictEqual([]);
  });
});
