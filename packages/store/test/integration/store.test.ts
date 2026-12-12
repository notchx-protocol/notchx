import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { Grade, Rating } from '@notchx/grading';

import { openStore } from '../../src/index.ts';

import type { MarketSnapshot, NewRun, Store } from '../../src/index.ts';

const MARKET: MarketSnapshot = {
  priceUsd: 1,
  fdvUsd: 1_000_000,
  marketCapUsd: 1_000_000,
  reserveUsd: 100_000,
  volumeUsd24h: 50_000,
  priceChangePercent24h: 0,
  mainPoolAddress: 'Pool1',
  dexId: 'orca',
};

function rating(grade: Grade, score: number): Rating {
  return {
    methodology: 'notchx-v1',
    grade,
    score,
    scoreGrade: grade,
    caps: [],
    factors: [],
    flags: [],
  };
}

function run(asOf: string, grades: Record<string, [Grade, number]>): NewRun {
  return {
    startedAt: asOf,
    asOf,
    methodology: 'notchx-v1',
    payload: JSON.stringify(grades),
    payloadSha256: 'f'.repeat(64),
    entries: Object.entries(grades).map(([symbol, [grade, score]]) => ({
      token: { address: `${symbol}-mint`, name: symbol, symbol },
      rating: rating(grade, score),
      market: MARKET,
    })),
  };
}

describe('store', () => {
  let store: Store;

  beforeEach(() => {
    store = openStore(':memory:');
    store.saveRun(run('2026-12-12T00:00:00Z', { AAA1: ['BBB', 62], BEE: ['B', 44] }));
    store.saveRun(
      run('2026-12-13T00:00:00Z', { AAA1: ['A', 71], BEE: ['B', 43], SEA: ['CCC', 33] }),
    );
  });

  afterEach(() => {
    store.close();
  });

  it('returns the latest rating per token with its previous grade', () => {
    expect(
      store
        .latestRatings()
        .map(({ symbol, grade, previousGrade }) => [symbol, grade, previousGrade]),
    ).toStrictEqual([
      ['AAA1', 'A', 'BBB'],
      ['BEE', 'B', 'B'],
      ['SEA', 'CCC', null],
    ]);
  });

  it('lists only tokens rated in the latest run', () => {
    store.saveRun(run('2026-12-14T00:00:00Z', { BEE: ['BB', 52] }));

    expect(store.latestRatings().map(({ symbol }) => symbol)).toStrictEqual(['BEE']);
    expect(store.tokenHistory(store.latestRatings()[0]?.address ?? '')).toHaveLength(3);
  });

  it('derives rating actions from history, skipping affirmations', () => {
    expect(
      store.ratingActions().map(({ symbol, kind, grade }) => [symbol, kind, grade]),
    ).toStrictEqual([
      ['SEA', 'initial', 'CCC'],
      ['AAA1', 'upgrade', 'A'],
      ['BEE', 'initial', 'B'],
      ['AAA1', 'initial', 'BBB'],
    ]);
  });

  it('lists a token history newest first', () => {
    expect(store.tokenHistory('AAA1-mint').map((entry) => entry.grade)).toStrictEqual(['A', 'BBB']);
  });

  it('keeps the exact payload and the on-chain commitment of a run', () => {
    const latest = store.latestRun();
    expect(latest).toMatchObject({ tokenCount: 3, commitment: null });

    store.recordCommitment(latest?.id ?? 0, {
      signature: 'sig1',
      cluster: 'devnet',
      committedAt: '2026-12-13T00:01:00Z',
    });

    expect(store.getRun(latest?.id ?? 0)).toMatchObject({
      payload: JSON.stringify({ AAA1: ['A', 71], BEE: ['B', 43], SEA: ['CCC', 33] }),
      commitment: { signature: 'sig1', cluster: 'devnet' },
    });
  });

  it('saves nothing when a run fails halfway', () => {
    const broken = run('2026-12-14T00:00:00Z', { DUP: ['A', 70] });
    const duplicated = { ...broken, entries: [...broken.entries, ...broken.entries] };

    expect(() => store.saveRun(duplicated)).toThrow(/UNIQUE/);
    expect(store.latestRun()?.asOf).toBe('2026-12-13T00:00:00Z');
  });
});
