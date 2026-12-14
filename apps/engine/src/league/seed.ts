import { MAX_STAKE, MIN_STAKE } from '@notchx/programs';

/**
 * How much of the seed each place gets, the leader first: a prior that the leader is likelier to
 * win. It pays out like any bet, so the leader's bettors share more and earn less, and an
 * underdog pays more: high risk, high return.
 */
const PLACE_WEIGHTS = [30, 22, 17, 13, 10, 8] as const;

function withinLimits(stake: bigint): bigint {
  if (stake < MIN_STAKE) {
    return MIN_STAKE;
  }
  return stake > MAX_STAKE ? MAX_STAKE : stake;
}

/**
 * NotchX's seed bets for a season: `budget` split over its players in standing order (leader
 * first) by `PLACE_WEIGHTS`, each within the program's stake limits. Places past the weights get
 * the last weight.
 */
export function seedStakes(
  players: readonly string[],
  budget: bigint,
): { readonly player: string; readonly stake: bigint }[] {
  const weights = players.map((_, index) =>
    BigInt(PLACE_WEIGHTS[Math.min(index, PLACE_WEIGHTS.length - 1)] ?? 1),
  );
  const total = weights.reduce((sum, weight) => sum + weight, 0n);
  return players.map((player, index) => {
    const share = total === 0n ? 0n : (budget * (weights[index] ?? 0n)) / total;
    return { player, stake: withinLimits(share) };
  });
}
