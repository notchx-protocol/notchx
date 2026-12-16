import { describe, expect, it } from 'vitest';

import { HEIGHT, raceGeometry, WIDTH } from './race-geometry.ts';

import type { SeasonRace } from '@/lib/api';

const START = 1_800_000_000;
const HOUR = 3600;

const race = (series: SeasonRace['series']): SeasonRace => ({
  season: { id: 1, startsAt: START, lockAt: START + 12 * HOUR, endsAt: START + 24 * HOUR },
  series,
});

const flat = (player: string) => ({ player, points: [{ at: START, average: 0 }], calls: [] });

describe('raceGeometry', () => {
  const two = race([
    {
      player: 'a',
      points: [
        { at: START, average: 0 },
        { at: START + HOUR, average: 4 },
      ],
      calls: [START + 600],
    },
    {
      player: 'b',
      points: [
        { at: START, average: 0 },
        { at: START + HOUR, average: -2 },
      ],
      calls: [],
    },
  ]);

  it('runs over the whole season and holds each line from its last run to now', () => {
    const { lines, runs, lockX } = raceGeometry(two, START + 6 * HOUR);
    const [a, b] = lines;
    expect(lockX).toBe(WIDTH / 2);
    expect(runs.map(({ at }) => at)).toStrictEqual([START, START + HOUR]);
    expect(a?.values).toStrictEqual([0, 4]);
    expect(a?.lastRunX).toBeCloseTo(WIDTH / 24);
    expect(a?.tip.x).toBe(WIDTH / 4);
    expect(a?.calls).toStrictEqual([(600 / (24 * HOUR)) * WIDTH]);
    // Higher returns sit higher: a smaller y. Apart, each avatar sits on its own line's end.
    expect(a?.tip.y).toBeLessThan(b?.tip.y ?? 0);
    expect(a?.avatarY).toBe(a?.tip.y);
    expect(b?.avatarY).toBe(b?.tip.y);
  });

  it('stops at the last run until the clock is read, and at the finish', () => {
    expect(raceGeometry(two, null).lines[0]?.tip.x).toBeCloseTo(WIDTH / 24);
    expect(raceGeometry(two, START + 40 * HOUR).lines[0]?.tip.x).toBe(WIDTH);
  });

  it('keeps 0 off the edges before anyone scores', () => {
    const { yTicks } = raceGeometry(race([flat('a')]), START);
    expect(yTicks.at(0)?.value).toBeLessThan(0);
    expect(yTicks.at(-1)?.value).toBeGreaterThan(0);
  });

  it('keeps level avatars apart, centred on their line', () => {
    const { lines } = raceGeometry(
      race(['a', 'b', 'c'].map((player) => flat(player))),
      START + HOUR,
    );
    const [top = 0, middle = 0, bottom = 0] = lines
      .map(({ avatarY }) => avatarY)
      .toSorted((left, right) => left - right);
    expect(middle - top).toBeGreaterThanOrEqual(24);
    expect(bottom - middle).toBeGreaterThanOrEqual(24);
    expect(middle).toBe(lines[0]?.tip.y);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThanOrEqual(HEIGHT);
  });
});
