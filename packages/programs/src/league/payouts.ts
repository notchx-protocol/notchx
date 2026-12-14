import { EARLY_BONUS_BPS, SETTLE_WINDOW_SECONDS } from './constants.ts';

import type { Bet, Entry, Season } from './accounts.ts';

/** When entries and bets close: halfway through the season. */
export const lockAt = (season: Pick<Season, 'startsAt' | 'endsAt'>): number =>
  season.startsAt + Math.trunc((season.endsAt - season.startsAt) / 2);

/** What a stake placed at `now` counts for, as the program weighs it. */
export function stakeWeight(
  season: Pick<Season, 'startsAt' | 'endsAt'>,
  stake: bigint,
  now: number,
): bigint {
  const lock = lockAt(season);
  const window = lock - season.startsAt;
  if (window <= 0) {
    return stake;
  }
  const remaining = Math.min(Math.max(lock - Math.max(now, season.startsAt), 0), window);
  return stake + (stake * BigInt(remaining) * EARLY_BONUS_BPS) / 10_000n / BigInt(window);
}

const share = (amount: bigint, bps: number) => (amount * BigInt(bps)) / 10_000n;

/** Whether everyone takes their SOL back: cancelled, or NotchX missed the settlement window. */
export const isRefunding = (season: Season, now: number): boolean =>
  season.status === 'refunding' ||
  (season.status === 'open' && now >= season.endsAt + SETTLE_WINDOW_SECONDS);

/** What a bet pays back now, as `close_bet` would; undefined while there is no result. */
export function betPayout(season: Season, bet: Bet, now: number): bigint | undefined {
  if (isRefunding(season, now) || (season.status === 'settled' && season.winnerWeight === 0n)) {
    return bet.stake;
  }
  if (season.status !== 'settled') {
    return undefined;
  }
  return bet.agent === season.winner
    ? bet.stake + (season.pool * bet.weight) / season.winnerWeight
    : 0n;
}

/**
 * What `stake` on `agent` placed at `now` would return if the agent wins and nobody else bets:
 * the stake back, plus every other stake less the commission and the backers' share of the
 * prize, split by weight.
 */
export function projectedReturn(season: Season, agent: Entry, stake: bigint, now: number): bigint {
  const weight = stakeWeight(season, stake, now);
  const prize = season.pot - share(season.pot, season.feeBps);
  const losing = season.staked - agent.staked;
  const pool = losing - share(losing, season.rakeBps) + share(prize, season.backerShareBps);
  return stake + (pool * weight) / (agent.weight + weight);
}
