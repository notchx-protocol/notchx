import { describe, expect, it } from 'vitest';

import { METHODOLOGY_VERSION } from '@notchx/grading';
import type { Grade } from '@notchx/grading';

import { buildTrackRecord } from './track-record.ts';

import type { PriceObservation, RatedToken } from './types.ts';

const T0 = Date.parse('2026-12-12T00:00:00.000Z');

function at(hours: number): string {
  return new Date(T0 + hours * 3_600_000).toISOString();
}

function rated(symbol: string, grade: Grade, score: number, runId = 1, hours = 0): RatedToken {
  return {
    address: `${symbol}-mint`,
    name: symbol,
    symbol,
    runId,
    asOf: at(hours),
    grade,
    previousGrade: null,
    score,
    rating: {
      methodology: METHODOLOGY_VERSION,
      grade,
      score,
      scoreGrade: grade,
      caps: [],
      factors: [],
      flags: [],
    },
    market: {
      priceUsd: null,
      fdvUsd: null,
      marketCapUsd: null,
      reserveUsd: null,
      volumeUsd24h: null,
      priceChangePercent24h: null,
      mainPoolAddress: null,
      dexId: null,
    },
    metadata: null,
  };
}

/** One observation per `[hoursAfterT0, price]`, numbered as consecutive runs from 1. */
function prices(
  symbol: string,
  points: readonly (readonly [number, number])[],
): PriceObservation[] {
  return points.map(([hours, priceUsd], index) => ({
    address: `${symbol}-mint`,
    runId: index + 1,
    observedAt: at(hours),
    priceUsd,
  }));
}

describe('buildTrackRecord', () => {
  it('measures the horizon and the whole history since the first grade', () => {
    const record = buildTrackRecord({
      fromRunId: 1,
      initial: [rated('AAA1', 'AA', 82)],
      current: [rated('AAA1', 'A', 74, 4, 36)],
      observations: prices('AAA1', [
        [0, 1],
        [12, 0.4],
        [24, 0.9],
        [36, 1.2],
      ]),
    });

    const [token] = record.tokens;
    expect(token?.initial.priceUsd).toBe(1);
    expect(token?.currentGrade).toBe('A');
    expect(token?.hoursTracked).toBe(36);
    expect(token?.horizon?.returnPercent).toBeCloseTo(-10);
    expect(token?.horizon?.maxDrawdownPercent).toBeCloseTo(-60);
    expect(token?.sinceRating?.returnPercent).toBeCloseTo(20);
    expect(record.since).toBe(at(0));
  });

  it('reports no drawdown when the price never fell below the rating price', () => {
    const record = buildTrackRecord({
      fromRunId: 1,
      initial: [rated('UP', 'A', 72)],
      current: [],
      observations: prices('UP', [
        [0, 1],
        [24, 1.5],
      ]),
    });

    expect(record.tokens[0]?.horizon).toStrictEqual({ returnPercent: 50, maxDrawdownPercent: 0 });
  });

  it('leaves the horizon empty until the history covers it, or when the price came too late', () => {
    const record = buildTrackRecord({
      fromRunId: 1,
      initial: [rated('SHORT', 'B', 44), rated('LATE', 'B', 42)],
      current: [],
      observations: [
        ...prices('SHORT', [
          [0, 1],
          [20, 0.8],
        ]),
        ...prices('LATE', [
          [0, 1],
          [28, 0.8],
        ]),
      ],
    });

    expect(record.tokens.map((token) => token.horizon)).toStrictEqual([null, null]);
    expect(record.tokens.map((token) => token.sinceRating?.returnPercent)).toStrictEqual([
      expect.closeTo(-20),
      expect.closeTo(-20),
    ]);
  });

  it('withholds band statistics below the minimum sample', () => {
    const symbols = ['ONE', 'TWO', 'THREE'] as const;
    const finals = [0.9, 1, 1.3];
    const lows = [0.4, 1, 1];
    const all = buildTrackRecord({
      fromRunId: 1,
      initial: [...symbols.map((symbol) => rated(symbol, 'A', 70)), rated('RISKY', 'CCC', 33)],
      current: [],
      observations: [
        ...symbols.flatMap((symbol, index) =>
          prices(symbol, [
            [0, 1],
            [12, lows[index] ?? 1],
            [24, finals[index] ?? 1],
          ]),
        ),
        ...prices('RISKY', [
          [0, 1],
          [24, 0.1],
        ]),
      ],
    });

    const [investment, speculative, highRisk] = all.bands;
    expect(investment).toMatchObject({ tokens: 3, measured: 3, severeLossShare: 1 / 3 });
    expect(investment?.medianReturnPercent).toBeCloseTo(0);
    expect(investment?.medianMaxDrawdownPercent).toBeCloseTo(0);
    expect(speculative).toMatchObject({ tokens: 0, measured: 0, medianReturnPercent: null });
    expect(highRisk).toMatchObject({
      tokens: 1,
      measured: 1,
      medianReturnPercent: null,
      severeLossShare: null,
    });
  });

  it('counts grade migrations, with tokens that left the universe last', () => {
    const record = buildTrackRecord({
      fromRunId: 1,
      initial: [rated('KEEP', 'A', 71), rated('DROP', 'A', 70), rated('GONE', 'CCC', 31)],
      current: [rated('KEEP', 'BBB', 65, 2, 1)],
      observations: [],
    });

    expect(record.transitions).toStrictEqual([
      { from: 'A', to: 'BBB', count: 1 },
      { from: 'A', to: null, count: 1 },
      { from: 'CCC', to: null, count: 1 },
    ]);
    expect(record.tokens.map((token) => token.symbol)).toStrictEqual(['KEEP', 'DROP', 'GONE']);
    expect(record.tokens[0]?.sinceRating).toBeNull();
  });
});
