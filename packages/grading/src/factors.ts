import type { Candle, TokenInfo, TokenPool } from '@notchx/coingecko';

export type FactorId = 'liquidity' | 'activity' | 'stability' | 'holders' | 'controls' | 'age';

/** Data gaps and warning signs. Missing data always lowers a score (fail closed). */
export type Flag =
  | 'no_pools'
  | 'high_churn'
  | 'short_price_history'
  | 'holder_data_missing'
  | 'authority_unknown'
  | 'developer_holding_unknown'
  | 'pool_age_unknown';

export type MetricValue = number | string | null;

export interface FactorResult {
  readonly id: FactorId;
  /** Share of the composite score; all weights add up to 1. */
  readonly weight: number;
  /** 0 (riskiest) to 100 (safest). */
  readonly score: number;
  /** The measured inputs, shown next to the score. */
  readonly metrics: Readonly<Record<string, MetricValue>>;
  readonly flags: readonly Flag[];
}

export const FACTOR_WEIGHTS: Readonly<Record<FactorId, number>> = {
  liquidity: 0.25,
  activity: 0.15,
  stability: 0.2,
  holders: 0.2,
  controls: 0.15,
  age: 0.05,
};

/** Fewer daily candles than this means price stability cannot be measured. */
export const MIN_PRICE_HISTORY_DAYS = 7;
/** 24h volume above this multiple of pooled liquidity suggests wash trading. */
export const HIGH_CHURN_TURNOVER = 10;

const DAY_MS = 86_400_000;

function clamp(score: number): number {
  return Math.min(100, Math.max(0, score));
}

/** Linear score: `worst` maps to 0, `best` to 100. Works in either direction. */
export function linearScore(value: number, worst: number, best: number): number {
  return clamp(((value - worst) / (best - worst)) * 100);
}

/** Like linearScore on a log10 scale, for quantities that span orders of magnitude. */
export function logScore(value: number, worst: number, best: number): number {
  return value <= 0 ? 0 : linearScore(Math.log10(value), Math.log10(worst), Math.log10(best));
}

function round(value: number, digits = 4): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function factor(
  id: FactorId,
  score: number,
  metrics: Record<string, MetricValue>,
  flags: Flag[] = [],
): FactorResult {
  return { id, weight: FACTOR_WEIGHTS[id], score: round(score, 1), metrics, flags };
}

/**
 * Total pooled liquidity: $10k scores 0, $10M scores 100. `otherPools` counts the pools left
 * out because they trade against assets that are not QUOTE_ASSETS.
 */
export function liquidityFactor(pools: readonly TokenPool[], otherPools = 0): FactorResult {
  const reserveUsd = sum(pools.map((pool) => pool.reserveUsd ?? 0));
  return factor(
    'liquidity',
    logScore(reserveUsd, 10_000, 10_000_000),
    { reserveUsd: round(reserveUsd, 2), poolCount: pools.length, otherPools },
    pools.length === 0 ? ['no_pools'] : [],
  );
}

/**
 * 24h traders across pools: 50 scores 0, 50,000 scores 100. Volume above
 * HIGH_CHURN_TURNOVER × liquidity halves the score.
 */
export function activityFactor(pools: readonly TokenPool[]): FactorResult {
  const traders = sum(
    pools.map((pool) => pool.transactions24h.buyers + pool.transactions24h.sellers),
  );
  const volumeUsd = sum(pools.map((pool) => pool.volumeUsd24h ?? 0));
  const reserveUsd = sum(pools.map((pool) => pool.reserveUsd ?? 0));
  const turnover = reserveUsd > 0 ? volumeUsd / reserveUsd : null;
  const isHighChurn = turnover !== null && turnover > HIGH_CHURN_TURNOVER;
  const score = logScore(traders, 50, 50_000) * (isHighChurn ? 0.5 : 1);
  return factor(
    'activity',
    score,
    {
      traders24h: traders,
      volumeUsd24h: round(volumeUsd, 2),
      turnover: turnover === null ? null : round(turnover, 2),
    },
    isHighChurn ? ['high_churn'] : [],
  );
}

/**
 * Daily closes of the main pool. Daily volatility 25% scores 0 and 2% scores 100;
 * max drawdown 90% scores 0 and 10% scores 100. The factor is their average.
 */
export function stabilityFactor(candles: readonly Candle[]): FactorResult {
  const closes = candles.map((candle) => candle.close).filter((close) => close > 0);
  if (closes.length < MIN_PRICE_HISTORY_DAYS) {
    return factor(
      'stability',
      0,
      { days: closes.length, dailyVolatility: null, maxDrawdown: null },
      ['short_price_history'],
    );
  }

  const returns = closes.slice(1).map((close, index) => Math.log(close / (closes[index] ?? close)));
  const mean = sum(returns) / returns.length;
  const volatility = Math.sqrt(sum(returns.map((value) => (value - mean) ** 2)) / returns.length);

  let peak = 0;
  let maxDrawdown = 0;
  for (const close of closes) {
    peak = Math.max(peak, close);
    maxDrawdown = Math.max(maxDrawdown, (peak - close) / peak);
  }

  const score = (linearScore(volatility, 0.25, 0.02) + linearScore(maxDrawdown, 0.9, 0.1)) / 2;
  return factor('stability', score, {
    days: closes.length,
    dailyVolatility: round(volatility),
    maxDrawdown: round(maxDrawdown),
  });
}

/**
 * Top-10 holders' share: 90% scores 0, 10% scores 100 (70% of the factor).
 * Holder count: 100 scores 0, 100,000 scores 100 (30%).
 */
export function holdersFactor(token: TokenInfo): FactorResult {
  const { top10HolderPercent, holderCount } = token;
  const concentrationScore =
    top10HolderPercent === null ? 0 : linearScore(top10HolderPercent, 90, 10);
  const countScore = holderCount === null ? 0 : logScore(holderCount, 100, 100_000);
  return factor(
    'holders',
    concentrationScore * 0.7 + countScore * 0.3,
    { top10HolderPercent, holderCount },
    top10HolderPercent === null || holderCount === null ? ['holder_data_missing'] : [],
  );
}

/**
 * Revoked mint and freeze authorities score 50 each; active or unknown score 0.
 * A developer holding above 10% of supply, or an unreported one, costs 25 points.
 */
export function controlsFactor(token: TokenInfo): FactorResult {
  const { mintAuthority, freezeAuthority, developerHoldingPercent } = token;
  const authorityPoints =
    (mintAuthority === 'revoked' ? 50 : 0) + (freezeAuthority === 'revoked' ? 50 : 0);
  const developerPenalty =
    developerHoldingPercent === null || developerHoldingPercent > 10 ? 25 : 0;
  const flags: Flag[] = [];
  if (mintAuthority === 'unknown' || freezeAuthority === 'unknown') {
    flags.push('authority_unknown');
  }
  if (developerHoldingPercent === null) {
    flags.push('developer_holding_unknown');
  }
  return factor(
    'controls',
    clamp(authorityPoints - developerPenalty),
    {
      mintAuthority,
      freezeAuthority,
      honeypot: token.honeypot,
      developerHoldingPercent,
    },
    flags,
  );
}

/** Age of the oldest pool: 1 day scores 0, 365 days scores 100. */
export function ageFactor(pools: readonly TokenPool[], asOf: Date): FactorResult {
  const createdTimes = pools
    // Missing or invalid dates parse to NaN and are dropped.
    .map((pool) => Date.parse(pool.createdAt ?? ''))
    .filter((time) => Number.isFinite(time));
  if (createdTimes.length === 0) {
    return factor('age', 0, { ageDays: null }, ['pool_age_unknown']);
  }
  const ageDays = (asOf.getTime() - Math.min(...createdTimes)) / DAY_MS;
  return factor('age', logScore(ageDays, 1, 365), { ageDays: round(ageDays, 1) });
}
