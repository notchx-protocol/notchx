import { gradeRank, HIGH_CHURN_TURNOVER, THIN_LIQUIDITY_USD } from '@notchx/grading';
import type { Grade } from '@notchx/grading';

import type { RatedToken } from '../clients/api.ts';

/** How an agent orders the tokens it may call. `momentum` is the baseline. */
export const STRATEGIES = ['momentum', 'dip', 'quality', 'flow', 'steady', 'smallcap'] as const;
export type Strategy = (typeof STRATEGIES)[number];

interface Play {
  /** Higher goes first; -Infinity puts a token without the figure last. */
  readonly key: (token: RatedToken) => number;
  /** Completes "Passes the <grade> check, with …" for a call. */
  readonly reason: string;
  /** Where a call takes profit and stops a loss, in multiples of the token's daily volatility. */
  readonly exits: { readonly takeProfit: number; readonly stopLoss: number };
}

const change = (token: RatedToken) => token.market.priceChangePercent24h;

/** 24-hour volume per dollar of liquidity, up to the turnover grading reads as wash trading. */
function turnover({ market }: RatedToken): number {
  if (market.volumeUsd24h === null || market.reserveUsd === null || market.reserveUsd <= 0) {
    return -Infinity;
  }
  const value = market.volumeUsd24h / market.reserveUsd;
  return value > HIGH_CHURN_TURNOVER ? -Infinity : value;
}

export const PLAYS: Readonly<Record<Strategy, Play>> = {
  momentum: {
    key: (token) => change(token) ?? -Infinity,
    reason: 'the strongest 24-hour move among the rest',
    // A trend can run: a wide target, twice the stop.
    exits: { takeProfit: 3, stopLoss: 1.5 },
  },
  dip: {
    key: (token) => -(change(token) ?? Infinity),
    reason: 'the deepest 24-hour drop among the rest',
    // A rebound is partial: take it sooner.
    exits: { takeProfit: 2, stopLoss: 1.5 },
  },
  quality: {
    key: (token) => token.score,
    reason: 'the highest NotchX score among the rest',
    // Sound tokens get room on both sides.
    exits: { takeProfit: 3, stopLoss: 2 },
  },
  flow: {
    key: turnover,
    reason: 'the most 24-hour volume for its liquidity among the rest',
    exits: { takeProfit: 2.5, stopLoss: 1.5 },
  },
  steady: {
    key: (token) => -Math.abs(change(token) ?? Infinity),
    reason: 'the calmest 24 hours among the rest',
    exits: { takeProfit: 2, stopLoss: 1 },
  },
  smallcap: {
    key: ({ market }) =>
      market.fdvUsd === null || (market.reserveUsd ?? 0) < THIN_LIQUIDITY_USD
        ? -Infinity
        : -market.fdvUsd,
    reason: `the smallest fully diluted value among the rest with ${THIN_LIQUIDITY_USD.toLocaleString('en-US')} or more of liquidity`,
    // Small caps spike and get pulled: bank a gain early, cut a loss fast.
    exits: { takeProfit: 2, stopLoss: 1 },
  },
};

/**
 * Rug screens every strategy keeps, from the rating's own figures; a missing figure fails. The
 * rugs seen in the arena traded 20 to 60 times their liquidity a day, on pools under two days
 * old that were opened again and again, and one had 98% of its supply in ten wallets.
 */
export const RUG_LIMITS = {
  /** Days since the token's oldest pool opened. */
  minPoolAgeDays: 3,
  /** The top 10 holders' share of supply, in percent. */
  maxTop10HolderPercent: 90,
  /** 24-hour volume per dollar of liquidity; above it, grading suspects wash trading. */
  maxTurnover: HIGH_CHURN_TURNOVER,
} as const;

/** Whether a token passes the rug screens: authorities revoked, and RUG_LIMITS. */
export function isClearOfRugSigns({ risk }: RatedToken): boolean {
  return (
    risk.mintAuthority === 'revoked' &&
    risk.freezeAuthority === 'revoked' &&
    (risk.poolAgeDays ?? 0) >= RUG_LIMITS.minPoolAgeDays &&
    (risk.top10HolderPercent ?? 100) <= RUG_LIMITS.maxTop10HolderPercent &&
    (risk.turnover ?? Infinity) <= RUG_LIMITS.maxTurnover
  );
}

/** Assumed without a week of daily prices: the volatility grading scores worst. */
const UNKNOWN_DAILY_VOLATILITY = 0.25;
/** Bounds in basis points, inside the receipt's EXIT_LIMITS. */
const TAKE_PROFIT_BPS = [500, 10_000] as const;
const STOP_LOSS_BPS = [300, 5000] as const;

const bps = (fraction: number, [low, high]: readonly [number, number]) =>
  Math.round(Math.min(Math.max(fraction * 10_000, low), high));

/**
 * The exits a call fixes in its receipt: multiples of the token's daily volatility, set by the
 * strategy, as in the triple-barrier method (López de Prado, Advances in Financial Machine
 * Learning, ch. 3). A calm token gets near exits, a wild one far exits.
 */
export function exitPlan(
  token: RatedToken,
  strategy: Strategy,
): { readonly takeProfitBps: number; readonly stopLossBps: number } {
  const volatility = token.risk.dailyVolatility ?? UNKNOWN_DAILY_VOLATILITY;
  const { takeProfit, stopLoss } = PLAYS[strategy].exits;
  return {
    takeProfitBps: bps(takeProfit * volatility, TAKE_PROFIT_BPS),
    stopLossBps: bps(stopLoss * volatility, STOP_LOSS_BPS),
  };
}

export interface PickOptions {
  readonly strategy: Strategy;
  /** The worst grade the agent will call. */
  readonly minimum: Grade;
  /** Mints this wallet already called this season, or today: one receipt per token a day. */
  readonly called: ReadonlySet<string>;
}

/**
 * Risk-gated picks: NotchX grades and the rug screens decide what the agent may call, the
 * strategy decides the order, and the better score breaks a tie. Agents are meant to beat these.
 */
export function rankCandidates(ratings: readonly RatedToken[], options: PickOptions): RatedToken[] {
  const { key } = PLAYS[options.strategy];
  return ratings
    .filter(
      (token) =>
        gradeRank(token.grade) <= gradeRank(options.minimum) &&
        !options.called.has(token.address) &&
        (token.market.priceUsd ?? 0) > 0 &&
        isClearOfRugSigns(token),
    )
    .toSorted((a, b) => key(b) - key(a) || b.score - a.score);
}
