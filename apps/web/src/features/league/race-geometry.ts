import { monotonePath, niceTicks } from '@/features/token/price-chart-data';

import type { SeasonRace } from '@/lib/api';

export const WIDTH = 800;
export const HEIGHT = 200;
/** The height one avatar takes at a line's end, in chart units, so two never overlap. */
const AVATAR_ROOM = 24;

export interface RaceLine {
  readonly player: string;
  /** A smooth path through every run. */
  readonly path: string;
  /** The average at each run. */
  readonly values: readonly number[];
  /** The line's end: the last run's average, held to now. */
  readonly tip: { readonly x: number; readonly y: number };
  /** Where the last run is, so the hold from there to the tip can be drawn apart. */
  readonly lastRunX: number;
  /** Where the avatar sits: as near the tip's height as it can without overlapping another. */
  readonly avatarY: number;
  /** The x of each counted call. */
  readonly calls: readonly number[];
}

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

interface Group {
  readonly players: string[];
  readonly ys: number[];
  top: number;
}

/** Merges the last group into the one before it while the two overlap, centred on their mean. */
function mergeOverlaps(groups: Group[]): void {
  let last = groups.at(-1);
  let before = groups.at(-2);
  while (
    last !== undefined &&
    before !== undefined &&
    before.top + before.players.length * AVATAR_ROOM > last.top
  ) {
    groups.pop();
    before.players.push(...last.players);
    before.ys.push(...last.ys);
    const span = (before.players.length - 1) * AVATAR_ROOM;
    const mean = before.ys.reduce((sum, value) => sum + value, 0) / before.ys.length;
    before.top = clamp(mean - span / 2, 0, HEIGHT - span);
    last = before;
    before = groups.at(-2);
  }
}

/**
 * Avatars at their tips' heights; ones that would overlap form a group centred on their tips'
 * mean, kept inside the box, so each stays as near its own line as it can.
 */
function spread(tips: readonly { readonly player: string; readonly y: number }[]) {
  const groups: Group[] = [];
  const topDown = tips.toSorted((left, right) => left.y - right.y);
  for (const { player, y } of topDown) {
    groups.push({ players: [player], ys: [y], top: y });
    mergeOverlaps(groups);
  }
  return new Map(
    groups.flatMap(({ players, top }) =>
      players.map((player, index) => [player, top + index * AVATAR_ROOM] as const),
    ),
  );
}

/**
 * The race drawn over the whole season, start to finish, in a WIDTH × HEIGHT box: every line
 * from 0 at the start through each run, then held at the last run's average to `now` (to the
 * last run while the clock is unknown).
 */
export function raceGeometry(race: SeasonRace, now: number | null) {
  const { startsAt, lockAt, endsAt } = race.season;
  const runs = race.series[0]?.points.map(({ at }) => at) ?? [startsAt];
  const lastRun = runs.at(-1) ?? startsAt;
  const until = clamp(now ?? lastRun, lastRun, endsAt);
  const series = race.series.map(({ player, points, calls }) => ({
    player,
    calls,
    values: runs.map((_, index) => (points[index] ?? points.at(-1))?.average ?? 0),
  }));
  // A little either side of 0 always, so the start line never sits on the edge.
  const values = series.flatMap((line) => line.values);
  const ticks = niceTicks(Math.min(-1, ...values), Math.max(1, ...values));
  const [bottom, top] = [ticks[0] ?? -1, ticks.at(-1) ?? 1];
  const x = (at: number) => ((at - startsAt) / Math.max(1, endsAt - startsAt)) * WIDTH;
  const y = (value: number) => HEIGHT - ((value - bottom) / (top - bottom || 1)) * HEIGHT;
  const avatars = spread(
    series.map(({ player, values: own }) => ({ player, y: y(own.at(-1) ?? 0) })),
  );
  const lines: RaceLine[] = series.map(({ player, values: own, calls }) => ({
    player,
    path: monotonePath(runs.map((at, index) => ({ x: x(at), y: y(own[index] ?? 0) }))),
    values: own,
    tip: { x: x(until), y: y(own.at(-1) ?? 0) },
    lastRunX: x(lastRun),
    avatarY: avatars.get(player) ?? 0,
    calls: calls.map((at) => x(at)),
  }));
  return {
    lines,
    runs: runs.map((at) => ({ at, x: x(at) })),
    yTicks: ticks.map((value) => ({ value, y: y(value) })),
    lockX: x(lockAt),
  };
}
