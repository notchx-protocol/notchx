import { describe, expect, it } from 'vitest';

import { MIN_STAKE, stakeWeight } from '@notchx/programs';
import type { Entry, Season } from '@notchx/programs';

import {
  AGENT_FLOOR,
  AGENT_TARGET,
  agentTopUp,
  CROWD_STAKES,
  crowdPick,
  oddsFor,
  seedStakes,
  topUps,
} from './seed.ts';

import type { Address } from '@solana/kit';

const SOL = 1_000_000_000n;

describe('seedStakes', () => {
  it('puts the most on the leader and the least on the last place', () => {
    const stakes = seedStakes(['a', 'b', 'c', 'd', 'e', 'f'], (3n * SOL) / 2n);

    expect(stakes.map(({ stake }) => Number(stake) / 1e9)).toStrictEqual([
      0.45, 0.33, 0.255, 0.195, 0.15, 0.12,
    ]);
    expect(stakes.map(({ player }) => player)).toStrictEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });

  it('keeps every stake at least the least the program takes', () => {
    expect(seedStakes(['a', 'b', 'c'], SOL / 100n).at(-1)?.stake).toBe(MIN_STAKE);
    expect(seedStakes([], SOL)).toStrictEqual([]);
  });
});

const STARTS = 1_797_252_000;
const NOW = STARTS + 7 * 3600;
const at = (text: string) => text as Address;

/** Season 1 as seeded, with the standings since: the agent seeded second has fallen to fourth. */
const SEASON: Season = {
  address: at('season'),
  id: 1,
  entryFee: SOL / 20n,
  startsAt: STARTS,
  endsAt: STARTS + 24 * 3600,
  feeBps: 1000,
  rakeBps: 500,
  backerShareBps: 2000,
  entrants: 6,
  pot: (3n * SOL) / 10n,
  staked: (3n * SOL) / 2n,
  bets: 6,
  escrow: (3n * SOL) / 2n,
  pool: 0n,
  winnerWeight: 0n,
  status: 'open',
  winner: undefined,
  resultSha256: undefined,
};

const entry = (player: string, sol: number): Entry => {
  const staked = BigInt(Math.round(sol * 1e9));
  return {
    address: at(`entry-${player}`),
    season: SEASON.address,
    player: at(player),
    joinedAt: STARTS,
    staked,
    weight: stakeWeight(SEASON, staked, STARTS + 1200),
    backers: 1,
  };
};

const STANDINGS = [
  entry('daring', 0.45),
  entry('jolly', 0.255),
  entry('eager', 0.195),
  entry('mighty', 0.33),
  entry('bright', 0.15),
  entry('indigo', 0.12),
];

/** The odds down the standings once the plan's stakes are in. */
function oddsAfter(plan: ReturnType<typeof topUps>): number[] {
  let season = SEASON;
  const entries = STANDINGS.map((item) => {
    const extra = plan
      .filter(({ player }) => player === item.player)
      .reduce((sum, { stake }) => sum + stake, 0n);
    season = { ...season, staked: season.staked + extra };
    return {
      ...item,
      staked: item.staked + extra,
      weight: item.weight + stakeWeight(SEASON, extra, NOW),
    };
  });
  return entries.map((item) => oddsFor(season, item, NOW));
}

describe('topUps', () => {
  it('tops up the agents that climbed until each place pays less than the next', () => {
    const before = oddsAfter([]);
    expect(before[2]).toBeGreaterThan(before[3] ?? 0);

    const plan = topUps({ season: SEASON, entries: STANDINGS, now: NOW, budget: SOL });
    const after = oddsAfter(plan);

    expect(plan.map(({ player }) => player)).toStrictEqual(['jolly', 'eager']);
    for (let place = 0; place < after.length - 1; place += 1) {
      expect((after[place] ?? 0) * 1.05).toBeLessThanOrEqual(after[place + 1] ?? 0);
    }
    expect(plan.reduce((sum, { stake }) => sum + stake, 0n)).toBeLessThan(SOL / 2n);
  });

  it('fixes the top places first when only one wallet is free', () => {
    const [first] = topUps({ season: SEASON, entries: STANDINGS, now: NOW, budget: SOL });
    const after = oddsAfter(first === undefined ? [] : [first]);

    expect(after[0] ?? 0).toBeLessThan(after[1] ?? 0);
    expect(after[1] ?? 0).toBeLessThan(after[2] ?? 0);
  });

  it('adds nothing when the order holds or the budget is spent', () => {
    const plan = topUps({ season: SEASON, entries: STANDINGS, now: NOW, budget: SOL });
    const ordered = STANDINGS.map((item) => {
      const extra = plan.find(({ player }) => player === item.player)?.stake ?? 0n;
      return {
        ...item,
        staked: item.staked + extra,
        weight: item.weight + stakeWeight(SEASON, extra, NOW),
      };
    });
    const staked = plan.reduce((sum, { stake }) => sum + stake, SEASON.staked);

    expect(
      topUps({ season: { ...SEASON, staked }, entries: ordered, now: NOW, budget: SOL }),
    ).toStrictEqual([]);
    expect(topUps({ season: SEASON, entries: STANDINGS, now: NOW, budget: 0n })).toStrictEqual([]);
  });
});

describe('agentTopUp', () => {
  it('fills an agent below the floor back up to the target, and leaves the rest alone', () => {
    expect(agentTopUp(196_000_000n)).toBe(0n);
    expect(agentTopUp(AGENT_FLOOR)).toBe(0n);
    expect(agentTopUp(AGENT_FLOOR - 1n)).toBe(AGENT_TARGET - AGENT_FLOOR + 1n);
    expect(agentTopUp(0n)).toBe(AGENT_TARGET);
  });
});

describe('crowdPick', () => {
  const players = ['a', 'b', 'c', 'd', 'e', 'f'];
  const window = { from: 1000, until: 44_200 };

  it('fixes an agent, a stake and a moment inside the window', () => {
    const pick = crowdPick(2, 3, players, window);
    expect(pick).toStrictEqual(crowdPick(2, 3, players, window));
    expect(players).toContain(pick?.player);
    expect(CROWD_STAKES).toContain(pick?.stake);
    expect(pick?.at).toBeGreaterThanOrEqual(window.from);
    expect(pick?.at).toBeLessThan(window.until);
    expect(crowdPick(2, 3, [], window)).toBeUndefined();
  });

  it('spreads the wallets over agents, stakes and moments', () => {
    const picks = Array.from({ length: 12 }, (_, wallet) => crowdPick(2, wallet, players, window));
    expect(new Set(picks.map((pick) => pick?.player)).size).toBeGreaterThan(2);
    expect(new Set(picks.map((pick) => pick?.stake)).size).toBeGreaterThan(2);
    expect(new Set(picks.map((pick) => Math.floor((pick?.at ?? 0) / 3600))).size).toBeGreaterThan(
      4,
    );
  });
});
