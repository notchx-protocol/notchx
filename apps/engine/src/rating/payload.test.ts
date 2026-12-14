import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { rateToken } from '@notchx/grading';
import { AS_OF, flatCandles, pool, token } from '@notchx/grading/testing';
import type { RatingEntry } from '@notchx/store';

import { buildPayload, memoText } from './payload.ts';

function entry(address: string): RatingEntry {
  return {
    token: { address, name: address, symbol: address },
    rating: rateToken({
      token: token({ address }),
      pools: [pool({ baseTokenAddress: address })],
      candles: flatCandles(30),
      asOf: AS_OF,
    }),
    market: {
      priceUsd: 1,
      fdvUsd: null,
      marketCapUsd: null,
      reserveUsd: null,
      volumeUsd24h: null,
      priceChangePercent24h: null,
      mainPoolAddress: null,
      dexId: null,
    },
  };
}

describe('buildPayload', () => {
  it('gives the same bytes whatever the entry order', () => {
    const asOf = AS_OF.toISOString();

    expect(buildPayload(asOf, [entry('b'), entry('a'), entry('C')])).toStrictEqual(
      buildPayload(asOf, [entry('C'), entry('a'), entry('b')]),
    );
  });

  it('hashes exactly the payload it returns', () => {
    const { payload, sha256 } = buildPayload(AS_OF.toISOString(), [entry('a')]);

    expect(sha256).toBe(createHash('sha256').update(payload).digest('hex'));
    expect(JSON.parse(payload)).toMatchObject({
      version: 'notchx-run-v1',
      methodology: 'notchx-v2',
      ratings: [{ address: 'a', grade: 'AAA', factors: { liquidity: 100 } }],
    });
  });
});

describe('memoText', () => {
  it('names the run and the payload hash', () => {
    expect(memoText(7, 'ab'.repeat(32))).toBe(`notchx-run-v1 run=7 sha256=${'ab'.repeat(32)}`);
  });
});
