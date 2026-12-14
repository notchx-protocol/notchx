import { address } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { betPayout, lockAt, projectedReturn, stakeWeight } from './payouts.ts';

import type { Bet, Entry, Season } from './accounts.ts';
import type { Address } from '@solana/kit';

const SEASON = address('Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx');
const PLAYER = address('2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM');
const OTHER = address('7ThWmmKvpFHn7RPwYuYdPYy5SmuCoEHjWDae8ug2EE8x');
const SOL = 1_000_000_000n;
const STARTS = 1_800_000_000;
const ENDS = STARTS + 86_400;

/** The program's own test: Alice and Bob enter, Carol and Dave back Alice, Erin backs Bob. */
const OPEN: Season = {
  address: SEASON,
  id: 7,
  entryFee: SOL / 20n,
  startsAt: STARTS,
  endsAt: ENDS,
  feeBps: 1000,
  rakeBps: 500,
  backerShareBps: 2000,
  entrants: 2,
  pot: SOL / 10n,
  staked: (6n * SOL) / 10n,
  bets: 3,
  escrow: (6n * SOL) / 10n,
  pool: 0n,
  winnerWeight: 0n,
  status: 'open',
  winner: undefined,
  resultSha256: undefined,
};

const bet = (agent: Address, stake: bigint, weight: bigint): Bet => ({
  address: SEASON,
  season: SEASON,
  bettor: OTHER,
  agent,
  stake,
  weight,
  placedAt: STARTS,
});

describe('league payouts', () => {
  it('weighs stakes and pays bets as the program does', () => {
    expect(lockAt(OPEN)).toBe(STARTS + 43_200);
    // Double at the start, one and a half halfway to the lock, the stake itself at the lock.
    expect(stakeWeight(OPEN, SOL, STARTS - 60)).toBe(2n * SOL);
    expect(stakeWeight(OPEN, SOL, STARTS + 21_600)).toBe((3n * SOL) / 2n);
    expect(stakeWeight(OPEN, SOL, lockAt(OPEN))).toBe(SOL);

    const carol = bet(PLAYER, (3n * SOL) / 10n, (6n * SOL) / 10n);
    const erin = bet(OTHER, (2n * SOL) / 10n, (4n * SOL) / 10n);
    expect(betPayout(OPEN, carol, ENDS)).toBeUndefined();
    const settled: Season = {
      ...OPEN,
      status: 'settled',
      winner: PLAYER,
      pool: 208_000_000n,
      winnerWeight: 750_000_000n,
    };
    expect(betPayout(settled, carol, ENDS)).toBe(466_400_000n);
    expect(betPayout(settled, erin, ENDS)).toBe(0n);
    // Nobody backed the winner, a cancel, or a missed window: every stake goes back.
    expect(betPayout({ ...settled, winnerWeight: 0n }, erin, ENDS)).toBe(erin.stake);
    expect(betPayout({ ...OPEN, status: 'refunding' }, carol, ENDS)).toBe(carol.stake);
    expect(betPayout(OPEN, carol, ENDS + 3 * 86_400)).toBe(carol.stake);
  });

  it('projects what a stake returns if its agent wins', () => {
    const alice: Entry = {
      address: SEASON,
      season: SEASON,
      player: PLAYER,
      joinedAt: STARTS,
      staked: (3n * SOL) / 10n,
      weight: (6n * SOL) / 10n,
      backers: 1,
    };
    const before = { ...OPEN, staked: (5n * SOL) / 10n };
    // Dave's 0.1 halfway to the lock, before he bets: the season ends as in the program's test.
    expect(projectedReturn(before, alice, SOL / 10n, STARTS + 21_600)).toBe(141_600_000n);
  });
});
