import { describe, expect, it } from 'vitest';

import { MIN_STAKE } from '@notchx/programs';

import {
  AGENT_FLOOR,
  AGENT_TARGET,
  agentTopUp,
  CROWD_STAKES,
  crowdPick,
  seedStakes,
} from './seed.ts';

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

  it('picks a higher place more often', () => {
    const counts = new Map<string, number>();
    for (let season = 1; season <= 100; season += 1) {
      for (let wallet = 0; wallet < 12; wallet += 1) {
        const player = crowdPick(season, wallet, players, window)?.player ?? '';
        counts.set(player, (counts.get(player) ?? 0) + 1);
      }
    }
    // 1,200 picks at weights 30 to 8 out of 100: about 360 on the leader, 96 on the last.
    expect(counts.get('a')).toBeGreaterThan(300);
    expect(counts.get('f')).toBeLessThan(150);
    expect(counts.get('a') ?? 0).toBeGreaterThan(counts.get('c') ?? 0);
    expect(counts.get('c') ?? 0).toBeGreaterThan(counts.get('f') ?? 0);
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
