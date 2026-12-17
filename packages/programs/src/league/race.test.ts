import { describe, expect, it } from 'vitest';

import { callPaths, seasonRace } from './race.ts';
import { LEAGUE_RULES, scoreSeason } from './score.ts';

import type { ScoreInput } from './score.ts';

// Before LEAGUE_RULES.from: scored by HOURLY_RULES.
const START = 1_797_000_000;
const HOUR = 3600;
const iso = (unix: number) => new Date(unix * 1000).toISOString();

const input: ScoreInput = {
  season: { id: 1, address: 'season', startsAt: START, endsAt: START + 24 * HOUR },
  entries: [
    { player: 'alice', joinedAt: START },
    { player: 'bob', joinedAt: START },
  ],
  receipts: [{ address: 'r1', mint: 'm1', caller: 'alice', postedAt: START + 600 }],
  prices: new Map([
    [
      'm1',
      [1, 2].map((priceUsd, index) => ({ observedAt: iso(START + (index + 1) * HOUR), priceUsd })),
    ],
  ]),
};

describe('seasonRace', () => {
  it('replays the season at each run, from 0 at the start', () => {
    const times = [
      START - HOUR,
      START + HOUR,
      START + 2 * HOUR,
      START + 2 * HOUR,
      START + 30 * HOUR,
    ];
    expect(seasonRace(input, times)).toStrictEqual([
      {
        player: 'alice',
        points: [
          { at: START, average: 0 },
          { at: START + HOUR, average: 0 },
          { at: START + 2 * HOUR, average: 100 },
        ],
        calls: [START + 600],
      },
      {
        player: 'bob',
        points: [
          { at: START, average: 0 },
          { at: START + HOUR, average: 0 },
          { at: START + 2 * HOUR, average: 0 },
        ],
        calls: [],
      },
    ]);
  });

  it('ends on the standings scored from the same data', () => {
    const [alice] = seasonRace(input, [START + 2 * HOUR]);
    expect(alice?.points.at(-1)?.average).toBe(scoreSeason(input).standings[0]?.average);
  });
});

describe('callPaths and seasonRace from LEAGUE_RULES.from', () => {
  const S = LEAGUE_RULES.from + 7 * HOUR;
  const at = (index: number) => S + 600 + index * 300;
  const candles: ScoreInput = {
    season: { id: 2, address: 'season', startsAt: S, endsAt: S + 24 * HOUR },
    entries: [{ player: 'alice', joinedAt: S }],
    receipts: [
      {
        address: 'r1',
        mint: 'm1',
        caller: 'alice',
        postedAt: S + 60,
        takeProfitBps: 10_000,
        stopLossBps: null,
      },
    ],
    prices: new Map(),
    // Flat, up to 1.5, then through the take profit at 2 in the third candle.
    candles: new Map([
      [
        'm1',
        [
          { startAt: at(0), open: 1, high: 1, low: 1, close: 1 },
          { startAt: at(1), open: 1, high: 1.5, low: 1, close: 1.5 },
          { startAt: at(2), open: 1.5, high: 2.5, low: 1.5, close: 2.2 },
          { startAt: at(3), open: 2.2, high: 3, low: 2.2, close: 3 },
        ],
      ],
    ]),
  };

  it('draws a call from 0 at its entry through each close to the change it left at', () => {
    expect(
      callPaths(candles, 'alice').map(({ points, exitBy }) => ({ points, exitBy })),
    ).toStrictEqual([
      {
        exitBy: 'take_profit',
        points: [
          { at: at(0), change: 0 },
          { at: at(1), change: 0 },
          { at: at(2), change: 50 },
          { at: at(3), change: 100 },
        ],
      },
    ]);
    expect(callPaths(candles, 'bob')).toStrictEqual([]);
  });

  it('replays the season from the candles that had closed at each moment', () => {
    const [alice] = seasonRace(candles, [at(2), at(3)]);
    // By at(2) the third candle is still open: no exit yet, so the call holds +50 over 10 stakes.
    expect(alice?.points).toStrictEqual([
      { at: S, average: 0 },
      { at: at(2), average: 5 },
      { at: at(3), average: 10 },
    ]);
  });
});
