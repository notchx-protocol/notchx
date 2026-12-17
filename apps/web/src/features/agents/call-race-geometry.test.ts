import { describe, expect, it } from 'vitest';

import { callRaceGeometry, changeAt, HEIGHT, WIDTH } from './call-race-geometry.ts';

import type { CallPath } from '@/lib/api';

const START = 1_800_000_000;
const HOUR = 3600;
const SEASON = { startsAt: START, endsAt: START + 24 * HOUR };

const call = (receipt: string, points: CallPath['points'], exitBy: CallPath['exitBy'] = 'end') => ({
  receipt,
  mint: `mint-${receipt}`,
  postedAt: START,
  change: points.at(-1)?.change ?? null,
  exitBy,
  points,
});

describe('changeAt', () => {
  const points = [
    { at: START + HOUR, change: 0 },
    { at: START + 2 * HOUR, change: 10 },
  ];

  it('holds the last change at or before a moment, and has none before the entry', () => {
    expect(changeAt(points, START)).toBeUndefined();
    expect(changeAt(points, START + HOUR)).toBe(0);
    expect(changeAt(points, START + 3 * HOUR)).toBe(10);
  });
});

describe('callRaceGeometry', () => {
  it('draws each priced call from its entry to where it left, and skips unpriced ones', () => {
    const { lines, moments, yTicks } = callRaceGeometry(
      SEASON,
      [
        call(
          'up',
          [
            { at: START + 6 * HOUR, change: 0 },
            { at: START + 12 * HOUR, change: 50 },
          ],
          'take_profit',
        ),
        call('down', [
          { at: START + 6 * HOUR, change: 0 },
          { at: START + 18 * HOUR, change: -20 },
        ]),
        call('unpriced', []),
      ],
      [],
    );

    expect(lines.map(({ receipt, change, exitBy }) => [receipt, change, exitBy])).toStrictEqual([
      ['up', 50, 'take_profit'],
      ['down', -20, 'end'],
    ]);
    // Each tip where the call left: halfway through the season above, three quarters below.
    const zero = yTicks.find((tick) => tick.value === 0)?.y ?? NaN;
    expect(lines[0]?.tip.x).toBe(WIDTH / 2);
    expect(lines[0]?.tip.y).toBeLessThan(zero);
    expect(lines[1]?.tip.x).toBe((WIDTH * 3) / 4);
    expect(lines[1]?.tip.y).toBeGreaterThan(zero);
    expect(moments.map(({ at }) => at)).toStrictEqual([
      START + 6 * HOUR,
      START + 12 * HOUR,
      START + 18 * HOUR,
    ]);
    expect(yTicks.at(-1)?.y).toBe(0);
    expect(yTicks[0]?.y).toBe(HEIGHT);
  });

  it('keeps logos of tips at the same height apart', () => {
    const { lines } = callRaceGeometry(
      SEASON,
      [call('a', [{ at: START + HOUR, change: 0 }]), call('b', [{ at: START + HOUR, change: 0 }])],
      [],
    );

    const [a = 0, b = 0] = lines.map(({ logoY }) => logoY);
    expect(Math.abs(a - b)).toBeGreaterThanOrEqual(24);
  });

  it('draws the score through its points, once there are two', () => {
    const one = callRaceGeometry(SEASON, [], [{ at: START, average: 0 }]);
    const two = callRaceGeometry(
      SEASON,
      [],
      [
        { at: START, average: 0 },
        { at: START + HOUR, average: 5 },
      ],
    );

    expect(one.score.path).toBeNull();
    expect(two.score.path).toMatch(/^M/);
  });
});
