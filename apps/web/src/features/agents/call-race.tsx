'use client';

import { useState, useSyncExternalStore } from 'react';

import { PercentChange } from '@/components/percent-change';
import { TokenLogo } from '@/components/token-logo';
import { formatPercent, shortAddress } from '@/lib/format';

import { callRaceGeometry, changeAt, HEIGHT, WIDTH } from './call-race-geometry.ts';

import type { CallLine } from './call-race-geometry.ts';
import type { CallPath } from '@/lib/api';
import type { KeyboardEvent, PointerEvent } from 'react';

const UTC = { timeZone: 'UTC', hourCycle: 'h23' } as const;
const MOMENT = new Intl.DateTimeFormat('en-GB', {
  ...UTC,
  dateStyle: 'medium',
  timeStyle: 'short',
});
const HOUR = new Intl.DateTimeFormat('en-GB', { ...UTC, timeStyle: 'short' });

/** Up and down, as PercentChange colours them. */
const UP = '#34d399';
const DOWN = '#f87171';
/** From a line's end to its logo, in pixels. */
const LOGO_GAP = 12;
const EXITS = { take_profit: 'took profit', stop_loss: 'stopped' } as const;

export interface CallToken {
  readonly symbol: string;
  readonly imageUrl: string | null;
}

const percent = (value: number, total: number) => `${String((value / total) * 100)}%`;
function unsubscribeNothing() {
  // Nothing was watched: the store only tells the server's render from the client's.
}
const subscribeNever = () => unsubscribeNothing;

const colorOf = (change: number) => (change < 0 ? DOWN : UP);

function exitNote(line: CallLine): string {
  return line.exitBy === 'take_profit' || line.exitBy === 'stop_loss' ? EXITS[line.exitBy] : '';
}

/** Each call's change at one moment, and the score, best first. */
function Readout({
  lines,
  tokens,
  score,
  at,
  x,
}: {
  readonly lines: readonly CallLine[];
  readonly tokens: Readonly<Record<string, CallToken>>;
  readonly score: number | undefined;
  readonly at: number;
  readonly x: number;
}) {
  const rows = lines
    .filter((line) => (line.points[0]?.at ?? Infinity) <= at)
    .map((line) => ({ line, value: changeAt(line.points, at) ?? 0 }))
    .toSorted((left, right) => right.value - left.value);
  return (
    // Rendered only after a hover or focus, so React sets these styles through the CSSOM.
    <div
      className="pointer-events-none absolute top-2 z-10 rounded-lg border-[0.5px] border-white/10 bg-[#1b1b1d] px-3 py-2 text-[12px] whitespace-nowrap shadow-xl shadow-black/40"
      style={{
        left: percent(x, WIDTH),
        transform: `translateX(${x > WIDTH / 2 ? 'calc(-100% - 10px)' : '10px'})`,
      }}
    >
      <p className="text-white/65">{MOMENT.format(at * 1000)} UTC</p>
      {score !== undefined && (
        <p className="mt-1.5 flex items-center gap-2 font-medium">
          <span className="w-14 text-[13px]">
            <PercentChange value={score} />
          </span>
          Score
        </p>
      )}
      <ul className="mt-1.5 space-y-1">
        {rows.map(({ line, value }) => {
          const token = tokens[line.mint];
          const symbol = token?.symbol ?? shortAddress(line.mint);
          const isClosed = at >= (line.points.at(-1)?.at ?? 0);
          return (
            <li key={line.receipt} className="flex items-center gap-2">
              <TokenLogo src={token?.imageUrl ?? null} symbol={symbol} />
              <span className="w-14 text-[13px] font-medium">
                <PercentChange value={value} />
              </span>
              <span className="text-white/65">
                ${symbol}
                {isClosed && exitNote(line) !== '' && (
                  <span className="text-white/45"> · {exitNote(line)}</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * An agent's season, call by call: every priced call starts at 0 at its entry and moves with its
 * token until it took profit, stopped or the season ended, green while up and red while down,
 * with the agent's score in white. Hover or focus reads every call at a moment.
 */
export function CallRace({
  season,
  calls,
  score,
  tokens,
}: {
  readonly season: {
    readonly id: number;
    readonly startsAt: number;
    readonly lockAt: number;
    readonly endsAt: number;
  };
  readonly calls: readonly CallPath[];
  readonly score: readonly { readonly at: number; readonly average: number }[];
  readonly tokens: Readonly<Record<string, CallToken>>;
}) {
  // False while rendering on the server: positioned logos wait for the browser (nonce CSP).
  const isHydrated = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  const [hover, setHover] = useState<number | null>(null);
  const [spotlight, setSpotlight] = useState<string | null>(null);
  const geometry = callRaceGeometry(season, calls, score);
  const { lines, moments, yTicks } = geometry;
  if (lines.length === 0) {
    return (
      <p className="text-[13px] text-white/65">
        No priced call yet this season. A call is priced from the first candle five minutes after
        it.
      </p>
    );
  }

  const zero = yTicks.find((tick) => tick.value === 0)?.y;
  const last = moments.length - 1;
  const hovered = hover === null ? undefined : moments[Math.min(hover, last)];
  const lockX =
    (Math.min(Math.max(season.lockAt - season.startsAt, 0), season.endsAt - season.startsAt) /
      Math.max(1, season.endsAt - season.startsAt)) *
    WIDTH;

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * WIDTH;
    let nearest = 0;
    for (const [index, moment] of moments.entries()) {
      if (Math.abs(moment.x - x) < Math.abs((moments[nearest]?.x ?? 0) - x)) {
        nearest = index;
      }
    }
    setHover(nearest);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    setHover(Math.max(0, Math.min(last, (hover ?? last) + step)));
  };
  const best = lines.toSorted((left, right) => right.change - left.change)[0];

  return (
    <figure>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[13px] text-white/65">Each call from its entry, and the score</p>
        <ul className="flex items-center gap-4 text-[12px] text-white/55">
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 rounded bg-white" />
            Score
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 rounded bg-emerald-400" />
            Call up
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 rounded bg-red-400" />
            Call down
          </li>
        </ul>
      </div>
      {/* Room on the left for the axis labels, and on the right for the logos at the tips. */}
      <div className="mr-10 ml-9">
        <div
          role="slider"
          aria-label="Moment shown in the chart"
          aria-valuemin={0}
          aria-valuemax={last}
          aria-valuenow={hover ?? last}
          aria-valuetext={`${MOMENT.format((moments[hover ?? last]?.at ?? 0) * 1000)} UTC`}
          tabIndex={0}
          className="relative mt-4 h-56 touch-none rounded focus-visible:outline-2 focus-visible:outline-white"
          onPointerMove={onPointerMove}
          onPointerLeave={() => {
            setHover(null);
          }}
          onFocus={() => {
            setHover(last);
          }}
          onBlur={() => {
            setHover(null);
          }}
          onKeyDown={onKeyDown}
        >
          <svg
            viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
            aria-hidden="true"
          >
            {yTicks.map((tick) => (
              <line
                key={tick.value}
                x1={0}
                x2={WIDTH}
                y1={tick.y}
                y2={tick.y}
                className={tick.y === zero ? 'stroke-white/30' : 'stroke-white/[0.07]'}
                strokeDasharray={tick.y === zero ? '3 3' : undefined}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <line
              x1={lockX}
              x2={lockX}
              y1={0}
              y2={HEIGHT}
              className="stroke-white/20"
              strokeDasharray="2 4"
              vectorEffect="non-scaling-stroke"
            />
            {lines.map((line) => (
              <path
                key={line.receipt}
                d={line.path}
                fill="none"
                stroke={colorOf(line.change)}
                strokeWidth={2}
                strokeLinecap="round"
                opacity={spotlight === null || spotlight === line.receipt ? 0.9 : 0.12}
                className="transition-opacity"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {geometry.score.path !== null && (
              <path
                d={geometry.score.path}
                fill="none"
                stroke="white"
                strokeWidth={2.5}
                strokeLinecap="round"
                opacity={spotlight === null ? 1 : 0.3}
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
          {/* Labels, the crosshair and the tips use percentages, so they keep their shape. */}
          <svg
            className="pointer-events-none absolute inset-0 size-full overflow-visible"
            aria-hidden="true"
          >
            {yTicks.map((tick) => (
              <text
                key={tick.value}
                x={0}
                y={percent(tick.y, HEIGHT)}
                dx={-6}
                dy={4}
                textAnchor="end"
                className="fill-white/45 text-[11px] tabular-nums"
              >
                {formatPercent(tick.value)}
              </text>
            ))}
            {hovered !== undefined && (
              <line
                x1={percent(hovered.x, WIDTH)}
                x2={percent(hovered.x, WIDTH)}
                y1="0"
                y2="100%"
                className="stroke-white/25"
              />
            )}
            {lines.map((line) => (
              <svg key={line.receipt} x={percent(line.tip.x, WIDTH)} overflow="visible">
                <line
                  x1={0}
                  x2={LOGO_GAP}
                  y1={percent(line.tip.y, HEIGHT)}
                  y2={percent(line.logoY, HEIGHT)}
                  stroke={colorOf(line.change)}
                  strokeOpacity={0.5}
                />
                <circle
                  cx={0}
                  cy={percent(line.tip.y, HEIGHT)}
                  // A call that left at an exit ends in a ring.
                  r={exitNote(line) === '' ? 3.5 : 4.5}
                  fill={exitNote(line) === '' ? colorOf(line.change) : 'none'}
                  stroke={colorOf(line.change)}
                  strokeWidth={2}
                />
              </svg>
            ))}
          </svg>
          {isHydrated &&
            lines.map((line) => {
              const token = tokens[line.mint];
              const symbol = token?.symbol ?? shortAddress(line.mint);
              return (
                <div
                  key={line.receipt}
                  className="absolute -translate-y-1/2"
                  style={{
                    left: `calc(${percent(line.tip.x, WIDTH)} + ${String(LOGO_GAP)}px)`,
                    top: percent(line.logoY, HEIGHT),
                  }}
                  title={[`${symbol}: ${formatPercent(line.change)}`, exitNote(line)]
                    .filter(Boolean)
                    .join(', ')}
                  onPointerEnter={() => {
                    setSpotlight(line.receipt);
                  }}
                  onPointerLeave={() => {
                    setSpotlight(null);
                  }}
                >
                  <TokenLogo src={token?.imageUrl ?? null} symbol={symbol} />
                </div>
              );
            })}
          {hovered !== undefined && hover !== null && (
            <Readout
              lines={lines}
              tokens={tokens}
              score={changeAt(
                score.map(({ at, average }) => ({ at, change: average })),
                hovered.at,
              )}
              at={hovered.at}
              x={hovered.x}
            />
          )}
        </div>
        <div className="mt-2 flex justify-between text-[11px] text-white/50 tabular-nums">
          <span>Start {HOUR.format(season.startsAt * 1000)}</span>
          <span>Bets close {HOUR.format(season.lockAt * 1000)}</span>
          <span>Finish {HOUR.format(season.endsAt * 1000)} UTC</span>
        </div>
      </div>
      <figcaption className="sr-only">
        Season {season.id}: {lines.length} priced calls.{' '}
        {best === undefined
          ? ''
          : `The best, $${tokens[best.mint]?.symbol ?? shortAddress(best.mint)}, is at ${formatPercent(best.change)}.`}
      </figcaption>
    </figure>
  );
}
