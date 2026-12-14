import { describe, expect, it } from 'vitest';

import { AS_OF, dailyCandles, flatCandles, pool, token } from '../test/builders.ts';

import {
  activityFactor,
  ageFactor,
  controlsFactor,
  holdersFactor,
  linearScore,
  liquidityFactor,
  logScore,
  stabilityFactor,
} from './factors.ts';

describe('score helpers', () => {
  it('maps worst to 0 and best to 100, clamped, in either direction', () => {
    expect(linearScore(90, 90, 10)).toBe(0);
    expect(linearScore(10, 90, 10)).toBe(100);
    expect(linearScore(50, 90, 10)).toBe(50);
    expect(linearScore(200, 0, 100)).toBe(100);
    expect(logScore(100_000, 10_000, 10_000_000)).toBeCloseTo(33.33, 2);
    expect(logScore(0, 10, 1000)).toBe(0);
  });
});

describe('liquidityFactor', () => {
  it('scores $10M of pooled liquidity at 100', () => {
    expect(liquidityFactor([pool()]).score).toBe(100);
  });

  it('flags a token without pools', () => {
    expect(liquidityFactor([])).toMatchObject({ score: 0, flags: ['no_pools'] });
  });
});

describe('activityFactor', () => {
  it('halves the score when volume churns far above liquidity', () => {
    const calm = activityFactor([pool({ volumeUsd24h: 1_000_000 })]);
    const churning = activityFactor([pool({ volumeUsd24h: 200_000_000 })]);

    expect(churning.score).toBe(calm.score / 2);
    expect(churning.flags).toStrictEqual(['high_churn']);
  });
});

describe('stabilityFactor', () => {
  it('needs a week of daily closes', () => {
    expect(stabilityFactor(flatCandles(6))).toMatchObject({
      score: 0,
      flags: ['short_price_history'],
    });
  });

  it('scores a flat price at 100', () => {
    expect(stabilityFactor(flatCandles(30)).score).toBe(100);
  });

  it('measures the drawdown from the running peak', () => {
    const result = stabilityFactor(dailyCandles([1, 2, 2, 1, 0.5, 0.4, 0.2, 0.3]));

    expect(result.metrics.maxDrawdown).toBeCloseTo(0.9, 10);
  });
});

describe('holdersFactor', () => {
  it('flags missing holder data and scores it as worst case', () => {
    const result = holdersFactor(token({ top10HolderPercent: null, holderCount: null }));

    expect(result).toMatchObject({ score: 0, flags: ['holder_data_missing'] });
  });
});

describe('controlsFactor', () => {
  it('gives no points for active or unknown authorities', () => {
    const result = controlsFactor(token({ mintAuthority: 'active', freezeAuthority: 'unknown' }));

    expect(result).toMatchObject({ score: 0, flags: ['authority_unknown'] });
  });

  it('takes 25 points when the developer holds over 10%', () => {
    expect(controlsFactor(token({ developerHoldingPercent: 12 })).score).toBe(75);
  });

  it('takes the same 25 points and flags an unreported developer holding', () => {
    expect(controlsFactor(token({ developerHoldingPercent: null }))).toMatchObject({
      score: 75,
      flags: ['developer_holding_unknown'],
    });
  });
});

describe('ageFactor', () => {
  it('scores a year-old pool at 100', () => {
    expect(ageFactor([pool({ createdAt: '2025-12-12T00:00:00Z' })], AS_OF).score).toBe(100);
  });

  it('flags an unknown pool age', () => {
    expect(ageFactor([pool({ createdAt: null })], AS_OF)).toMatchObject({
      score: 0,
      flags: ['pool_age_unknown'],
    });
  });
});
