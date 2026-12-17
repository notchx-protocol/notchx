import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { METHODOLOGY_VERSION } from '@notchx/grading';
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
    methodology: METHODOLOGY_VERSION,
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

  it('lists every token by its first rating, oldest first', () => {
    expect(
      store.initialRatings().map(({ symbol, grade, runId }) => [symbol, grade, runId]),
    ).toStrictEqual([
      ['AAA1', 'BBB', 1],
      ['BEE', 'B', 1],
      ['SEA', 'CCC', 2],
    ]);
    expect(store.ratedAddresses()).toStrictEqual(['AAA1-mint', 'BEE-mint', 'SEA-mint']);
    expect(
      store.initialRatings(2).map(({ symbol, grade, runId }) => [symbol, grade, runId]),
    ).toStrictEqual([
      ['AAA1', 'A', 2],
      ['BEE', 'B', 2],
      ['SEA', 'CCC', 2],
    ]);
  });

  it('observes the price of every rated token in its run', () => {
    expect(
      store.priceObservations().map(({ address, runId, priceUsd }) => [address, runId, priceUsd]),
    ).toStrictEqual([
      ['AAA1-mint', 1, 1],
      ['AAA1-mint', 2, 1],
      ['BEE-mint', 1, 1],
      ['BEE-mint', 2, 1],
      ['SEA-mint', 2, 1],
    ]);
  });

  it("lists one token's prices and the grade mix of recent runs", () => {
    expect(store.tokenPrices('AAA1-mint').map(({ runId }) => runId)).toStrictEqual([1, 2]);
    expect(store.tokenPrices('AAA1-mint', 2).map(({ runId }) => runId)).toStrictEqual([2]);

    expect(store.gradeMix(10)).toStrictEqual([
      { runId: 1, asOf: '2026-12-12T00:00:00Z', counts: { BBB: 1, B: 1 } },
      { runId: 2, asOf: '2026-12-13T00:00:00Z', counts: { A: 1, B: 1, CCC: 1 } },
    ]);
    expect(store.gradeMix(1).map(({ runId }) => runId)).toStrictEqual([2]);
    expect(store.gradeMix(10, 2).map(({ runId }) => runId)).toStrictEqual([2]);
  });

  it('keeps the latest metadata and fills logos only for tokens without any', () => {
    const metadata = {
      imageUrl: 'https://coin-images.coingecko.com/a/small.png',
      largeImageUrl: null,
      websites: ['https://aaa.example/'],
      twitterHandle: 'aaa',
      telegramHandle: null,
      discordUrl: null,
      farcasterUrl: null,
      description: 'A token.',
      categories: ['Meme'],
      coingeckoCoinId: null,
      gtVerified: true,
    };
    const next = run('2026-12-14T00:00:00Z', { AAA1: ['A', 72] });
    store.saveRun({
      ...next,
      entries: next.entries.map((entry) => ({ ...entry, metadata })),
    });
    store.recordLogos([
      { address: 'AAA1-mint', imageUrl: 'https://coin-images.coingecko.com/other.png' },
      { address: 'BEE-mint', imageUrl: 'https://coin-images.coingecko.com/bee.png' },
      { address: 'SEA-mint', imageUrl: null },
      { address: 'unknown-mint', imageUrl: 'https://coin-images.coingecko.com/x.png' },
    ]);

    expect(store.tokenHistory('AAA1-mint')[0]?.metadata).toStrictEqual(metadata);
    expect(
      store.initialRatings().map((token) => [token.symbol, token.metadata?.imageUrl]),
    ).toStrictEqual([
      ['AAA1', metadata.imageUrl],
      ['BEE', 'https://coin-images.coingecko.com/bee.png'],
      ['SEA', undefined],
    ]);
    expect(store.ratingActions().find((action) => action.symbol === 'AAA1')?.imageUrl).toBe(
      metadata.imageUrl,
    );
  });

  it('replaces the attestations with those of the latest run', () => {
    const written = { cluster: 'devnet', credential: 'cred', schema: 'schema' };
    store.replaceAttestations(1, {
      ...written,
      attested: [
        { tokenAddress: 'AAA1-mint', address: 'att-a', signature: 'sig-1' },
        { tokenAddress: 'BEE-mint', address: 'att-b', signature: 'sig-1' },
      ],
    });
    store.replaceAttestations(2, {
      ...written,
      attested: [{ tokenAddress: 'AAA1-mint', address: 'att-a', signature: 'sig-2' }],
    });

    expect(store.attestations()).toStrictEqual([
      { tokenAddress: 'AAA1-mint', address: 'att-a', runId: 2, signature: 'sig-2', ...written },
    ]);
  });

  it('records prices of tokens outside a run, keeps a total loss and drops unusable ones', () => {
    const runId = store.saveRun(run('2026-12-14T00:00:00Z', { AAA1: ['A', 72] }));

    store.recordPrices(runId, '2026-12-14T00:00:00Z', [
      { address: 'BEE-mint', priceUsd: 0.5 },
      { address: 'CAT-mint', priceUsd: -1 },
      { address: 'DOG-mint', priceUsd: NaN },
      { address: 'SEA-mint', priceUsd: 0 },
    ]);

    expect(
      store
        .priceObservations()
        .filter((observation) => observation.runId === runId)
        .map(({ address, priceUsd }) => [address, priceUsd]),
    ).toStrictEqual([
      ['AAA1-mint', 1],
      ['BEE-mint', 0.5],
      ['SEA-mint', 0],
    ]);
  });

  it('keeps the first record of a candle and drops unusable ones', () => {
    const candle = { timestamp: 3600, open: 1, high: 2, low: 0.5, close: 1.5, volume: 900 };
    store.recordCandles('BEE-mint', '1h', 'Pool1', [
      candle,
      { ...candle, timestamp: 7200, low: -1 },
      { ...candle, timestamp: 10_800, close: NaN },
      { ...candle, timestamp: 0, close: 0 },
    ]);
    // A later pool reporting the same hour does not rewrite it.
    store.recordCandles('BEE-mint', '1h', 'Pool2', [{ ...candle, close: 9 }]);
    store.recordCandles('BEE-mint', '5m', 'Pool1', [{ ...candle, timestamp: 3900 }]);

    expect(
      store.candles('BEE-mint', '1h').map(({ startAt, close, pool }) => [startAt, close, pool]),
    ).toStrictEqual([
      [0, 0, 'Pool1'],
      [3600, 1.5, 'Pool1'],
    ]);
    expect(store.candles('BEE-mint', '1h', 3600)).toHaveLength(1);
    expect(store.candles('BEE-mint', '5m')).toStrictEqual([
      { startAt: 3900, open: 1, high: 2, low: 0.5, close: 1.5, volumeUsd: 900, pool: 'Pool1' },
    ]);
  });

  it('keeps league seasons, and never replaces a final result', () => {
    const season = {
      id: 1,
      address: 'season-1',
      status: 'open' as const,
      entryFee: '50000000',
      startsAt: 1_800_000_000,
      endsAt: 1_800_086_400,
      feeBps: 1000,
      entrants: 1,
      pot: '50000000',
      winner: null,
      result: '{"draft":1}',
      resultSha256: 'aa',
      final: false,
      signature: null,
      scoredAt: '2026-12-14T00:00:00Z',
    };
    store.saveLeagueSeason(season);
    const settled = {
      ...season,
      status: 'settled' as const,
      winner: 'alice',
      result: '{"final":1}',
      resultSha256: 'bb',
      final: true,
      signature: 'sig-settle',
      pot: '0',
    };
    store.saveLeagueSeason(settled);
    // A later run reads the settled season again and rescores it; the settled result stays.
    store.saveLeagueSeason({
      ...settled,
      result: '{"late":1}',
      resultSha256: 'cc',
      final: false,
      signature: null,
      scoredAt: 'later',
    });
    expect(store.leagueSeason(1)).toStrictEqual({ ...settled, scoredAt: 'later' });
    store.saveLeagueSeason({ ...season, id: 2, address: 'season-2' });
    expect(store.leagueSeasons().map((stored) => stored.id)).toStrictEqual([2, 1]);
    expect(store.leagueSeason(3)).toBeUndefined();
  });
});

describe('store migration', () => {
  it('backfills price observations for runs saved before they existed', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'notchx-store-'));
    const file = path.join(directory, 'notchx.db');
    try {
      const first = openStore(file);
      first.saveRun(run('2026-12-12T00:00:00Z', { AAA1: ['BBB', 62] }));
      first.close();
      const raw = new DatabaseSync(file);
      raw.exec('DELETE FROM price_observations');
      raw.close();

      const reopened = openStore(file);
      expect(reopened.priceObservations()).toHaveLength(1);
      reopened.close();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe('store write version', () => {
  it('changes on a commit from another connection and on a data write through this one', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'notchx-store-'));
    const file = path.join(directory, 'notchx.db');
    try {
      const reader = openStore(file);
      const writer = openStore(file);
      const before = reader.writeVersion();
      expect(reader.writeVersion()).toBe(before);

      writer.saveRun(run('2026-12-12T00:00:00Z', { AAA1: ['BBB', 62] }));
      const afterOther = reader.writeVersion();
      expect(afterOther).not.toBe(before);

      reader.saveRun(run('2026-12-12T01:00:00Z', { AAA1: ['A', 70] }));
      const afterOwn = reader.writeVersion();
      expect(afterOwn).not.toBe(afterOther);

      // Signing in and nicknames are not data: cached reads stay valid.
      reader.saveSession('a'.repeat(64), 'wallet', 2_000_000_000, 1_000_000_000);
      reader.setNickname('wallet', 'someone', 1_000_000_000);
      reader.deleteSession('a'.repeat(64));
      expect(reader.writeVersion()).toBe(afterOwn);
      writer.close();
      reader.close();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
