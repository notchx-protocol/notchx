import { createHash } from 'node:crypto';

import { MIN_STAKE } from '@notchx/programs';

/**
 * How much of the seed each place gets, and how often a crowd wallet picks it, the leader first:
 * a prior that the leader is likelier to win. It pays out like any bet, so the leader's bettors
 * share more and earn less, and an underdog pays more: high risk, high return.
 */
const PLACE_WEIGHTS = [30, 22, 17, 13, 10, 8] as const;

/** The weight of a place, counted from 0; places past the weights get the last. */
const placeWeight = (index: number): number =>
  PLACE_WEIGHTS[Math.min(index, PLACE_WEIGHTS.length - 1)] ?? 1;

const atLeastMin = (stake: bigint): bigint => (stake < MIN_STAKE ? MIN_STAKE : stake);

/**
 * NotchX's seed bets for a season: `budget` split over its players in standing order (leader
 * first) by `PLACE_WEIGHTS`, each at least the least stake the program takes.
 */
export function seedStakes(
  players: readonly string[],
  budget: bigint,
): { readonly player: string; readonly stake: bigint }[] {
  const weights = players.map((_, index) => BigInt(placeWeight(index)));
  const total = weights.reduce((sum, weight) => sum + weight, 0n);
  return players.map((player, index) => {
    const share = total === 0n ? 0n : (budget * (weights[index] ?? 0n)) / total;
    return { player, stake: atLeastMin(share) };
  });
}

/** A reference agent below this can pay only a couple more entry fees (0.05 SOL each). */
export const AGENT_FLOOR = 150_000_000n;
/** What a top-up brings a reference agent back to. */
export const AGENT_TARGET = 500_000_000n;

/** Lamports the treasury sends a reference agent so it can keep joining: none above the floor. */
export function agentTopUp(balance: bigint): bigint {
  return balance < AGENT_FLOOR ? AGENT_TARGET - balance : 0n;
}

/** The stakes a crowd bet picks from, in lamports: 0.02 to 0.3 SOL. */
export const CROWD_STAKES = [
  20_000_000n,
  30_000_000n,
  50_000_000n,
  80_000_000n,
  100_000_000n,
  150_000_000n,
  200_000_000n,
  300_000_000n,
];

/**
 * A crowd wallet's bet in a season, fixed by the season and the wallet so a repeated run picks
 * the same: an agent from `players` (in standing order, the leader first), a stake, and a moment
 * between `from` and `until` to place it. The agent is drawn by `PLACE_WEIGHTS`, so the crowd
 * follows form the way people do, and the odds of a higher place usually fall. Each wallet gets
 * its own moment, so the bets fall unevenly through the window rather than all at once.
 */
export function crowdPick(
  season: number,
  wallet: number,
  players: readonly string[],
  window: { readonly from: number; readonly until: number },
): { readonly player: string; readonly stake: bigint; readonly at: number } | undefined {
  const digest = createHash('sha256')
    .update(`notchx-crowd/${String(season)}/${String(wallet)}`)
    .digest();
  const total = players.reduce((sum, _, index) => sum + placeWeight(index), 0);
  let ticket = digest.readUInt32LE(0) % Math.max(total, 1);
  let player: string | undefined;
  for (const [index, candidate] of players.entries()) {
    ticket -= placeWeight(index);
    if (ticket < 0) {
      player = candidate;
      break;
    }
  }
  const stake = CROWD_STAKES[digest.readUInt8(4) % CROWD_STAKES.length];
  const share = digest.readUInt32LE(8) / 0x1_00_00_00_00;
  const at = window.from + Math.floor(share * Math.max(window.until - window.from, 0));
  return player === undefined || stake === undefined ? undefined : { player, stake, at };
}
