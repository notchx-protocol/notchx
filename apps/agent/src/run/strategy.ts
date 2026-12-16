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
  },
  dip: {
    key: (token) => -(change(token) ?? Infinity),
    reason: 'the deepest 24-hour drop among the rest',
  },
  quality: {
    key: (token) => token.score,
    reason: 'the highest NotchX score among the rest',
  },
  flow: {
    key: turnover,
    reason: 'the most 24-hour volume for its liquidity among the rest',
  },
  steady: {
    key: (token) => -Math.abs(change(token) ?? Infinity),
    reason: 'the calmest 24 hours among the rest',
  },
  smallcap: {
    key: ({ market }) =>
      market.fdvUsd === null || (market.reserveUsd ?? 0) < THIN_LIQUIDITY_USD
        ? -Infinity
        : -market.fdvUsd,
    reason: `the smallest fully diluted value among the rest with $${THIN_LIQUIDITY_USD.toLocaleString('en-US')} or more of liquidity`,
  },
};

export interface PickOptions {
  readonly strategy: Strategy;
  /** The worst grade the agent will call. */
  readonly minimum: Grade;
  /** Mints this wallet already called this season, or today: one receipt per token a day. */
  readonly called: ReadonlySet<string>;
}

/**
 * Risk-gated picks: NotchX grades decide what the agent may call, the strategy decides the order,
 * and the better score breaks a tie. Agents are meant to beat these.
 */
export function rankCandidates(ratings: readonly RatedToken[], options: PickOptions): RatedToken[] {
  const { key } = PLAYS[options.strategy];
  return ratings
    .filter(
      (token) =>
        gradeRank(token.grade) <= gradeRank(options.minimum) &&
        !options.called.has(token.address) &&
        (token.market.priceUsd ?? 0) > 0,
    )
    .toSorted((a, b) => key(b) - key(a) || b.score - a.score);
}
