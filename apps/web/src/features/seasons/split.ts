/** A share of `amount` in basis points, rounded down as the league program rounds it. */
const share = (amount: bigint, bps: number): bigint => (amount * BigInt(bps)) / 10_000n;

export interface SplitInput {
  /** Entry fees paid in: the entry fee times the entrants. */
  readonly pot: bigint;
  readonly feeBps: number;
  readonly rakeBps: number;
  readonly backerShareBps: number;
  /** Every stake bet on the season. */
  readonly staked: bigint;
  /** What was bet on the winner, or on the leader while the season is still scored. */
  readonly winnerStaked: bigint;
}

export interface Split {
  /** What the winning agent takes home. */
  readonly prize: bigint;
  /** NotchX's fee on the pot and its commission on the losing stakes. */
  readonly cut: bigint;
  /** What the winner's backers share on top of their stakes. */
  readonly pool: bigint;
  /** What the winner's backers get back per SOL they bet, before the early bonus; none unbacked. */
  readonly backersReturn: number | undefined;
}

/**
 * How a season pays out, as the league program's `settle` splits it: the pot less NotchX's fee
 * goes to the winning agent, less the backers' share of it; the losing stakes, less NotchX's
 * commission, go to the winner's backers on top of their own stakes. Nobody backed the winner:
 * the agent keeps the whole prize and every stake goes back.
 */
export function seasonSplit(input: SplitInput): Split {
  const fee = share(input.pot, input.feeBps);
  const prize = input.pot - fee;
  if (input.winnerStaked === 0n) {
    return { prize, cut: fee, pool: 0n, backersReturn: undefined };
  }
  const bonus = share(prize, input.backerShareBps);
  const losing = input.staked - input.winnerStaked;
  const rake = share(losing, input.rakeBps);
  const pool = losing - rake + bonus;
  return {
    prize: prize - bonus,
    cut: fee + rake,
    pool,
    backersReturn: Number(input.winnerStaked + pool) / Number(input.winnerStaked),
  };
}
