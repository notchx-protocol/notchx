import { describe, expect, it } from 'vitest';

import { seasonRace } from './race.ts';
import { scoreSeason } from './score.ts';

import type { ScoreInput } from './score.ts';

const START = 1_800_000_000;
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
