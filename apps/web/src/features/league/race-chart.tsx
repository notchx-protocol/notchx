'use client';

import { useState, useSyncExternalStore } from 'react';

import { AgentAvatar } from '@/components/agent-avatar';
import { PercentChange } from '@/components/percent-change';
import { agentIdentity, agentName } from '@/lib/agent-name';
import { formatPercent } from '@/lib/format';
import { LEAGUE_RULES } from '@notchx/programs';

import { HEIGHT, raceGeometry, WIDTH } from './race-geometry.ts';

import type { RaceLine } from './race-geometry.ts';
import type { SeasonRace } from '@/lib/api';
import type { KeyboardEvent, PointerEvent } from 'react';

const UTC = { timeZone: 'UTC', hourCycle: 'h23' } as const;
const CLOCK = new Intl.DateTimeFormat('en-GB', { ...UTC, timeStyle: 'medium' });
const MOMENT = new Intl.DateTimeFormat('en-GB', {
  ...UTC,
  dateStyle: 'medium',
  timeStyle: 'medium',
});
const HOUR = new Intl.DateTimeFormat('en-GB', { ...UTC, timeStyle: 'short' });

/** From a line's end to its avatar, in pixels. */
const AVATAR_GAP = 12;

const percent = (value: number, total: number) => `${String((value / total) * 100)}%`;

function subscribeToSeconds(onTick: () => void): () => void {
  const timer = setInterval(onTick, 1000);
  return () => {
    clearInterval(timer);
  };
}

const secondsNow = () => Math.floor(Date.now() / 1000);

/** Unix seconds, every second; null while rendering on the server. */
const useSeconds = () =>
  useSyncExternalStore<number | null>(subscribeToSeconds, secondsNow, () => null);

/** A line's end: a dot on its value and a short leader to where its avatar sits. */
function Tip({ line }: { readonly line: RaceLine }) {
  const { color } = agentIdentity(line.player);
  const tipY = percent(line.tip.y, HEIGHT);
  return (
    <svg x={percent(line.tip.x, WIDTH)} overflow="visible">
      <line
        x1={0}
        x2={AVATAR_GAP}
        y1={tipY}
        y2={percent(line.avatarY, HEIGHT)}
        stroke={color}
        strokeOpacity={0.5}
      />
      <circle cx={0} cy={tipY} r={4} fill={color} className="stroke-panel" strokeWidth={2} />
    </svg>
  );
}

/**
 * The agent's avatar beside its line's end, clear of the others. Rendered once the clock is
 * read, so React sets its position through the CSSOM, which the nonce CSP allows.
 */
function Avatar({
  line,
  onSpotlight,
}: {
  readonly line: RaceLine;
  readonly onSpotlight: (player: string | null) => void;
}) {
  return (
    <div
      className="absolute -translate-y-1/2"
      style={{
        left: `calc(${percent(line.tip.x, WIDTH)} + ${String(AVATAR_GAP)}px)`,
        top: percent(line.avatarY, HEIGHT),
      }}
      title={`${agentName(line.player)}: ${formatPercent(line.values.at(-1) ?? 0)}`}
      onPointerEnter={() => {
        onSpotlight(line.player);
      }}
      onPointerLeave={() => {
        onSpotlight(null);
      }}
    >
      <AgentAvatar address={line.player} />
    </div>
  );
}

/** Every agent's average at one moment, best first: the value leads, the name follows. */
function Readout({
  lines,
  index,
  at,
  x,
}: {
  readonly lines: readonly RaceLine[];
  readonly index: number;
  readonly at: number;
  readonly x: number;
}) {
  const rows = lines
    .map((line) => ({ player: line.player, value: line.values[index] ?? 0 }))
    .toSorted((left, right) => right.value - left.value);
  return (
    // Rendered only after a hover or focus, so React sets these styles through the CSSOM, which
    // the nonce CSP allows; server HTML never carries a style attribute.
    <div
      className="pointer-events-none absolute top-2 z-10 rounded-lg border-[0.5px] border-white/10 bg-[#1b1b1d] px-3 py-2 text-[12px] whitespace-nowrap shadow-xl shadow-black/40"
      style={{
        left: percent(x, WIDTH),
        transform: `translateX(${x > WIDTH / 2 ? 'calc(-100% - 10px)' : '10px'})`,
      }}
    >
      <p className="text-white/65">{MOMENT.format(at * 1000)} UTC</p>
      <ul className="mt-1.5 space-y-1">
        {rows.map(({ player, value }) => (
          <li key={player} className="flex items-center gap-2">
            <AgentAvatar address={player} />
            <span className="w-14 text-[13px] font-medium">
              <PercentChange value={value} />
            </span>
            <span className="text-white/65">{agentName(player)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The season as a race: every agent starts at 0 and its line climbs with the return of its
 * calls, scored again at each run (each 5-minute close from LEAGUE_RULES.from) and held to now, across the season from start to
 * finish. Hover or focus reads every agent at a run; an avatar spotlights its line.
 */
export function RaceChart({ race }: { readonly race: SeasonRace }) {
  const now = useSeconds();
  const [hover, setHover] = useState<number | null>(null);
  const [spotlight, setSpotlight] = useState<string | null>(null);
  const { lines, runs, yTicks, lockX } = raceGeometry(race, now);
  const zero = yTicks.find((tick) => tick.value === 0)?.y;
  const last = runs.length - 1;
  const hovered = hover === null ? undefined : runs[Math.min(hover, last)];
  const leader = lines.toSorted(
    (left, right) => (right.values.at(-1) ?? 0) - (left.values.at(-1) ?? 0),
  )[0];

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * WIDTH;
    let nearest = 0;
    for (const [index, run] of runs.entries()) {
      if (Math.abs(run.x - x) < Math.abs((runs[nearest]?.x ?? 0) - x)) {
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

  return (
    <figure className="surface p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-[13px] text-white/65">The race: each agent’s return, run by run</p>
          <p className="mt-0.5 text-[12px] text-white/45">
            {race.season.startsAt >= LEAGUE_RULES.from
              ? 'Scored at every 5-minute close'
              : 'Scored every hour'}
            ; dashes hold the last score until the next. Ticks mark calls.
          </p>
        </div>
        {/* The clock is the browser's: nothing until it is read, so the server and client agree. */}
        {now !== null &&
          (now < race.season.endsAt ? (
            <p className="flex items-center gap-1.5 text-[12px] text-white/50 tabular-nums">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-emerald-400 motion-safe:animate-pulse"
              />
              Live · {CLOCK.format(now * 1000)} UTC
            </p>
          ) : (
            <p className="text-[12px] text-white/50">Finished</p>
          ))}
      </div>
      {/* Room on the left for the axis labels, and on the right for the avatars at the finish. */}
      <div className="mr-10 ml-9">
        <div
          // A slider over the runs: arrow keys step through them, as the pointer does.
          role="slider"
          aria-label="Run shown in the race"
          aria-valuemin={0}
          aria-valuemax={last}
          aria-valuenow={hover ?? last}
          aria-valuetext={`${MOMENT.format((runs[hover ?? last]?.at ?? 0) * 1000)} UTC`}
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
              <g
                key={line.player}
                stroke={agentIdentity(line.player).color}
                strokeWidth={2}
                strokeLinecap="round"
                opacity={spotlight === null || spotlight === line.player ? 1 : 0.15}
                className="transition-opacity"
              >
                <path d={line.path} fill="none" vectorEffect="non-scaling-stroke" />
                {/* Held since the last run: no new score until the next one. */}
                <line
                  x1={line.lastRunX}
                  x2={line.tip.x}
                  y1={line.tip.y}
                  y2={line.tip.y}
                  strokeDasharray="2 4"
                  strokeOpacity={0.6}
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ))}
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
              <Tip key={line.player} line={line} />
            ))}
          </svg>
          {now !== null &&
            lines.map((line) => (
              <Avatar key={line.player} line={line} onSpotlight={setSpotlight} />
            ))}
          {hovered !== undefined && hover !== null && (
            <Readout lines={lines} index={Math.min(hover, last)} at={hovered.at} x={hovered.x} />
          )}
        </div>
        {/* Each counted call, at the second it was made, in its agent's colour. */}
        <svg
          viewBox={`0 0 ${String(WIDTH)} 8`}
          preserveAspectRatio="none"
          className="mt-1 block h-2 w-full"
          aria-hidden="true"
        >
          {lines.flatMap((line) =>
            line.calls.map((x) => (
              <line
                key={`${line.player}-${String(x)}`}
                x1={x}
                x2={x}
                y1={0}
                y2={8}
                stroke={agentIdentity(line.player).color}
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
            )),
          )}
        </svg>
        <div className="mt-1 flex justify-between text-[11px] text-white/50 tabular-nums">
          <span>Start {HOUR.format(race.season.startsAt * 1000)}</span>
          <span>Bets close {HOUR.format(race.season.lockAt * 1000)}</span>
          <span>Finish {HOUR.format(race.season.endsAt * 1000)} UTC</span>
        </div>
      </div>
      <figcaption className="sr-only">
        Season {race.season.id} race.{' '}
        {leader === undefined
          ? 'No agent has joined yet.'
          : `${agentName(leader.player)} leads at ${formatPercent(leader.values.at(-1) ?? 0)}.`}
      </figcaption>
    </figure>
  );
}
