import { HEIGHT, spread, WIDTH } from '@/features/league/race-geometry';
import { monotonePath, niceTicks } from '@/features/token/price-chart-data';

import type { CallPath } from '@/lib/api';

export { HEIGHT, WIDTH } from '@/features/league/race-geometry';

export interface CallLine {
  readonly receipt: string;
  readonly mint: string;
  /** A smooth path from the call's entry through every price until it left. */
  readonly path: string;
  /** The change at its last price, in percent points. */
  readonly change: number;
  readonly exitBy: CallPath['exitBy'];
  readonly tip: { readonly x: number; readonly y: number };
  /** Where its logo sits: near the tip's height without overlapping another. */
  readonly logoY: number;
  readonly points: CallPath['points'];
}

/** The change at `at`: the last price at or before it, or undefined before the entry. */
export function changeAt(
  points: readonly { readonly at: number; readonly change: number }[],
  at: number,
): number | undefined {
  return points.findLast((point) => point.at <= at)?.change;
}

/**
 * Each priced call of an agent drawn over the season, start to finish, in a WIDTH × HEIGHT box:
 * a line from 0 at its entry through each price to where it left, and the agent's score along
 * them. `moments` are every time a price changed, for the crosshair.
 */
export function callRaceGeometry(
  season: { readonly startsAt: number; readonly endsAt: number },
  calls: readonly CallPath[],
  score: readonly { readonly at: number; readonly average: number }[],
) {
  const { startsAt, endsAt } = season;
  const priced = calls.filter((call) => call.points.length > 0);
  // A little either side of 0 always, so the zero line never sits on the edge.
  const values = [
    ...priced.flatMap((call) => call.points.map(({ change }) => change)),
    ...score.map(({ average }) => average),
  ];
  const ticks = niceTicks(Math.min(-1, ...values), Math.max(1, ...values));
  const [bottom, top] = [ticks[0] ?? -1, ticks.at(-1) ?? 1];
  const x = (at: number) =>
    (Math.min(Math.max(at - startsAt, 0), endsAt - startsAt) / Math.max(1, endsAt - startsAt)) *
    WIDTH;
  const y = (value: number) => HEIGHT - ((value - bottom) / (top - bottom || 1)) * HEIGHT;
  const tips = priced.map((call) => {
    const last = call.points.at(-1) ?? { at: startsAt, change: 0 };
    return { call, change: last.change, tip: { x: x(last.at), y: y(last.change) } };
  });
  const logos = spread(tips.map(({ call, tip }) => ({ key: call.receipt, y: tip.y })));
  const lines: CallLine[] = tips.map(({ call, change, tip }) => ({
    receipt: call.receipt,
    mint: call.mint,
    path: monotonePath(call.points.map((point) => ({ x: x(point.at), y: y(point.change) }))),
    change,
    exitBy: call.exitBy,
    tip,
    logoY: logos.get(call.receipt) ?? tip.y,
    points: call.points,
  }));
  const moments = [
    ...new Set([
      ...priced.flatMap((call) => call.points.map(({ at }) => at)),
      ...score.map(({ at }) => at),
    ]),
  ].toSorted((left, right) => left - right);
  return {
    lines,
    score: {
      path:
        score.length > 1
          ? monotonePath(score.map(({ at, average }) => ({ x: x(at), y: y(average) })))
          : null,
      points: score,
    },
    moments: moments.map((at) => ({ at, x: x(at) })),
    yTicks: ticks.map((value) => ({ value, y: y(value) })),
  };
}
