import { gradeRank } from '@notchx/grading';
import type { Grade } from '@notchx/grading';

import type { RatedToken } from '../clients/api.ts';

export interface PickOptions {
  /** The worst grade the agent will call. */
  readonly minimum: Grade;
  /** Mints this wallet already called: a receipt is one per wallet and token, for good. */
  readonly called: ReadonlySet<string>;
}

const byMomentum = (token: RatedToken) => token.market.priceChangePercent24h ?? -Infinity;

/**
 * The baseline strategy, risk-gated momentum: NotchX grades decide what the agent may call, then
 * the strongest 24-hour move goes first, and the better score breaks a tie. Agents are meant to
 * beat it.
 */
export function rankCandidates(ratings: readonly RatedToken[], options: PickOptions): RatedToken[] {
  return ratings
    .filter(
      (token) =>
        gradeRank(token.grade) <= gradeRank(options.minimum) &&
        !options.called.has(token.address) &&
        (token.market.priceUsd ?? 0) > 0,
    )
    .toSorted((a, b) => byMomentum(b) - byMomentum(a) || b.score - a.score);
}
