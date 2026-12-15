import type { Candle, TokenInfo, TokenPool } from '@notchx/coingecko';

import {
  activityFactor,
  ageFactor,
  controlsFactor,
  holdersFactor,
  liquidityFactor,
  MIN_PRICE_HISTORY_DAYS,
  stabilityFactor,
} from './factors.ts';
import { mainPool, qualifiedPools } from './pools.ts';
import { gradeForScore, worseGrade } from './scale.ts';

import type { FactorResult, Flag } from './factors.ts';
import type { Grade } from './scale.ts';

export const METHODOLOGY_VERSION = 'notchx-v1';

export type CapId =
  | 'honeypot'
  | 'no_market'
  | 'freeze_authority_active'
  | 'thin_liquidity'
  | 'price_crash'
  | 'mint_authority_active'
  | 'short_price_history';

export interface Cap {
  readonly id: CapId;
  /** The best grade a token can hold while this condition applies. */
  readonly maxGrade: Grade;
}

/** Below this much pooled liquidity, exits move the price too much for any grade above CCC. */
export const THIN_LIQUIDITY_USD = 10_000;

/**
 * A 24h fall at least this deep in the main pool caps the grade: a collapse or a rug may be under
 * way, and daily candles only see it a day later.
 */
export const CRASH_PERCENT = 50;

export const CAPS: readonly Cap[] = [
  { id: 'honeypot', maxGrade: 'D' },
  { id: 'no_market', maxGrade: 'D' },
  { id: 'freeze_authority_active', maxGrade: 'CCC' },
  { id: 'thin_liquidity', maxGrade: 'CCC' },
  { id: 'price_crash', maxGrade: 'CCC' },
  { id: 'mint_authority_active', maxGrade: 'B' },
  { id: 'short_price_history', maxGrade: 'BB' },
];

export interface RatingInput {
  readonly token: TokenInfo;
  readonly pools: readonly TokenPool[];
  /** Daily candles of the token's main pool, any order. */
  readonly candles: readonly Candle[];
  readonly asOf: Date;
}

export interface Rating {
  readonly methodology: typeof METHODOLOGY_VERSION;
  readonly grade: Grade;
  /** Weighted composite of the factor scores, 0–100. */
  readonly score: number;
  /** The grade the score alone would give, before caps. */
  readonly scoreGrade: Grade;
  readonly caps: readonly Cap[];
  readonly factors: readonly FactorResult[];
  readonly flags: readonly Flag[];
}

function isCapTriggered(
  id: CapId,
  input: RatingInput,
  pools: readonly TokenPool[],
  reserveUsd: number,
  days: number,
): boolean {
  switch (id) {
    case 'honeypot': {
      return input.token.honeypot === 'yes';
    }
    case 'no_market': {
      return pools.length === 0;
    }
    // An authority Coingecko does not report may still be active: worst case.
    case 'freeze_authority_active': {
      return input.token.freezeAuthority !== 'revoked';
    }
    case 'thin_liquidity': {
      return reserveUsd < THIN_LIQUIDITY_USD;
    }
    case 'price_crash': {
      const change = mainPool(input.token.address, input.pools)?.priceChangePercent24h ?? null;
      return change !== null && change <= -CRASH_PERCENT;
    }
    case 'mint_authority_active': {
      return input.token.mintAuthority !== 'revoked';
    }
    case 'short_price_history': {
      return days < MIN_PRICE_HISTORY_DAYS;
    }
  }
}

/** Grades one token. Pure: the same input always gives the same rating. */
export function rateToken(input: RatingInput): Rating {
  const candles = input.candles.toSorted((a, b) => a.timestamp - b.timestamp);
  const pools = qualifiedPools(input.token.address, input.pools);
  const liquidity = liquidityFactor(pools, input.pools.length - pools.length);
  const stability = stabilityFactor(candles);
  const factors = [
    liquidity,
    activityFactor(pools),
    stability,
    holdersFactor(input.token),
    controlsFactor(input.token),
    ageFactor(pools, input.asOf),
  ];

  const score =
    Math.round(factors.reduce((total, item) => total + item.weight * item.score, 0) * 10) / 10;
  const scoreGrade = gradeForScore(score);
  const reserveUsd = Number(liquidity.metrics.reserveUsd ?? 0);
  const days = Number(stability.metrics.days ?? 0);
  const caps = CAPS.filter((cap) => isCapTriggered(cap.id, input, pools, reserveUsd, days));
  let grade = scoreGrade;
  for (const cap of caps) {
    grade = worseGrade(grade, cap.maxGrade);
  }

  return {
    methodology: METHODOLOGY_VERSION,
    grade,
    score,
    scoreGrade,
    caps,
    factors,
    flags: [...new Set(factors.flatMap((item) => item.flags))],
  };
}
