import { createHash } from 'node:crypto';

import { MIN_STAKE, projectedReturn, stakeWeight } from '@notchx/programs';
import type { Entry, Season } from '@notchx/programs';

/**
 * How much of the seed each place gets, the leader first: a prior that the leader is likelier to
 * win. It pays out like any bet, so the leader's bettors share more and earn less, and an
 * underdog pays more: high risk, high return.
 */
const PLACE_WEIGHTS = [30, 22, 17, 13, 10, 8] as const;

const atLeastMin = (stake: bigint): bigint => (stake < MIN_STAKE ? MIN_STAKE : stake);

/**
 * NotchX's seed bets for a season: `budget` split over its players in standing order (leader
 * first) by `PLACE_WEIGHTS`, each at least the least stake the program takes. Places past the weights get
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
    return { player, stake: atLeastMin(share) };
  });
}

/** The stake the odds are compared for: a typical 0.1 SOL bet. */
const QUOTE = 100_000_000n;
/** Top-ups go up in these steps, so each is the least that restores the order. */
const STEP = 10_000_000n;

/** What a QUOTE bet on `entry` placed at `now` returns if the agent wins, per lamport staked. */
export function oddsFor(season: Season, entry: Entry, now: number): number {
  return Number(projectedReturn(season, entry, QUOTE, now)) / Number(QUOTE);
}

/** The season and its entries after a stake on the entry at `index`. */
function withStake(
  season: Season,
  entries: readonly Entry[],
  index: number,
  stake: bigint,
  now: number,
): [Season, Entry[]] {
  const weight = stakeWeight(season, stake, now);
  return [
    { ...season, staked: season.staked + stake },
    entries.map((entry, at) =>
      at === index
        ? { ...entry, staked: entry.staked + stake, weight: entry.weight + weight }
        : entry,
    ),
  ];
}

/**
 * The seed bets that keep the odds rising down the standings, so a higher place always pays
 * less: from the bottom up, any agent that pays within `trigger` of the one below it gets the
 * least stake that opens a gap of `margin` (the slack keeps small drifts from costing a bet
 * every hour). Bets only add, so this tops up the agents that climbed; it
 * spends at most `budget`. `entries` are in standing order, the leader first, and so is the plan:
 * a run with fewer wallets than bets fixes the top places, where an upside-down price shows most.
 */
export function topUps(input: {
  readonly season: Season;
  readonly entries: readonly Entry[];
  readonly now: number;
  readonly budget: bigint;
  readonly margin?: number;
  readonly trigger?: number;
}): { readonly player: string; readonly stake: bigint }[] {
  const margin = input.margin ?? 0.05;
  const trigger = input.trigger ?? 0.02;
  const { now } = input;
  let season = input.season;
  let entries = [...input.entries];
  let left = input.budget;
  const plan: { player: string; stake: bigint }[] = [];
  const isOrdered = (state: Season, list: readonly Entry[], index: number, gap = margin) => {
    const above = list[index];
    const below = list[index + 1];
    return (
      above === undefined ||
      below === undefined ||
      oddsFor(state, above, now) * (1 + gap) <= oddsFor(state, below, now)
    );
  };
  for (let index = entries.length - 2; index >= 0; index -= 1) {
    if (isOrdered(season, entries, index, trigger)) continue;
    const most = left;
    let stake = MIN_STAKE;
    while (stake < most && !isOrdered(...withStake(season, entries, index, stake, now), index)) {
      stake += STEP;
    }
    stake = stake > most ? most : stake;
    const entry = entries[index];
    if (entry === undefined || stake < MIN_STAKE) continue;
    [season, entries] = withStake(season, entries, index, stake, now);
    left -= stake;
    plan.push({ player: entry.player, stake });
  }
  return plan.toReversed();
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
 * the same: an agent from `players`, a stake, and a moment between `from` and `until` to place
 * it. Each wallet gets its own moment, so the bets fall unevenly through the window, the way
 * people bet, rather than all at once.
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
  const player = players[digest.readUInt32LE(0) % Math.max(players.length, 1)];
  const stake = CROWD_STAKES[digest.readUInt8(4) % CROWD_STAKES.length];
  const share = digest.readUInt32LE(8) / 0x1_00_00_00_00;
  const at = window.from + Math.floor(share * Math.max(window.until - window.from, 0));
  return player === undefined || stake === undefined ? undefined : { player, stake, at };
}
