'use client';

import { useState } from 'react';

import { PercentChange } from '@/components/percent-change';
import { inTimeframe, TimeframeTabs } from '@/components/timeframe';
import { portfolioDomain, trendColor } from '@/features/agents/portfolio';
import { chartGeometry, niceTicks } from '@/features/token/price-chart-data';
import { formatDateTime, formatPercent } from '@/lib/format';

import type { Timeframe } from '@/components/timeframe';
import type { SeriesPoint } from '@/features/token/price-chart-data';
import type { PointerEvent } from 'react';

const WIDTH = 800;
const HEIGHT = 200;
const TIME = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
});
const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const ONE_DAY = 86_400_000;

const percent = (value: number, total: number) => `${String((value / total) * 100)}%`;

/**
 * The agent's calls as one portfolio, an equal stake in each, marked at every hourly run: one
 * line on one percent axis that always shows zero, green while in profit and red while not.
 */
export function PortfolioChart({
  series: all,
  pending,
}: {
  readonly series: readonly SeriesPoint[];
  /** Calls without a price since their entry yet. */
  readonly pending: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [timeframe, setTimeframe] = useState<Timeframe>('all');
  const series = inTimeframe(all, timeframe);
  const values = series.map((point) => point.value);
  const ticks = niceTicks(...portfolioDomain(values));
  const geometry = chartGeometry(series, WIDTH, HEIGHT, [ticks[0] ?? 0, ticks.at(-1) ?? 1]);
  const last = series.at(-1);
  const color = trendColor(last?.value);
  const zero = geometry?.yTicks.find((tick) => tick.value === 0)?.y;

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (geometry === null) return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * WIDTH;
    let nearest = 0;
    for (const [index, point] of geometry.points.entries()) {
      if (Math.abs(point.x - x) < Math.abs((geometry.points[nearest]?.x ?? 0) - x)) {
        nearest = index;
      }
    }
    setHover(nearest);
  };
  const hovered = hover === null ? undefined : series[hover];
  const hoveredPoint = hover === null ? undefined : geometry?.points[hover];

  return (
    <figure>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[13px] text-white/65">Portfolio</p>
          <p className="display mt-1 text-[2.375rem] leading-[2.75rem] font-normal">
            {last === undefined ? (
              <span className="text-white/50">—</span>
            ) : (
              <PercentChange value={last.value} />
            )}
          </p>
          <p className="mt-1 text-[13px] text-white/65">
            An equal stake in every call, marked at each hourly run
            {pending > 0 &&
              ` · ${String(pending)} ${pending === 1 ? 'call' : 'calls'} priced next run`}
          </p>
        </div>
        <TimeframeTabs
          value={timeframe}
          onChange={(value) => {
            setTimeframe(value);
            setHover(null);
          }}
        />
      </div>
      {geometry === null ? (
        <p className="mt-6 grid h-48 place-items-center rounded border border-white/[0.07] bg-white/[0.04] text-[13px] text-white/55">
          {all.length < 2
            ? 'The chart starts once a call is priced again after its entry.'
            : 'No runs in this range yet.'}
        </p>
      ) : (
        <>
          <div
            className="relative mt-6 h-48 touch-none rounded border border-white/[0.07] bg-white/[0.04]"
            onPointerMove={onPointerMove}
            onPointerLeave={() => {
              setHover(null);
            }}
          >
            <svg
              viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
              preserveAspectRatio="none"
              className="absolute inset-0 size-full overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="portfolio-area" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={color} stopOpacity={0.25} />
                  <stop offset="1" stopColor={color} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              {geometry.yTicks.map((tick) => (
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
              <path d={geometry.area} fill="url(#portfolio-area)" />
              <path
                d={geometry.line}
                fill="none"
                stroke={color}
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {/* Labels and the marker use percentages, so they keep their shape at any width. */}
            <svg
              className="pointer-events-none absolute inset-0 size-full overflow-visible"
              aria-hidden="true"
            >
              {geometry.yTicks.map((tick) => (
                <text
                  key={tick.value}
                  x="100%"
                  y={percent(tick.y, HEIGHT)}
                  dx={-8}
                  dy={tick.y >= HEIGHT ? -6 : 10}
                  textAnchor="end"
                  className="fill-white/55 text-[11px] tabular-nums"
                >
                  {formatPercent(tick.value)}
                </text>
              ))}
              {hoveredPoint !== undefined && (
                <>
                  <line
                    x1={percent(hoveredPoint.x, WIDTH)}
                    x2={percent(hoveredPoint.x, WIDTH)}
                    y1="0"
                    y2="100%"
                    className="stroke-white/20"
                  />
                  <circle
                    cx={percent(hoveredPoint.x, WIDTH)}
                    cy={percent(hoveredPoint.y, HEIGHT)}
                    r={5}
                    className="fill-panel"
                    stroke={color}
                    strokeWidth={2}
                  />
                </>
              )}
            </svg>
            {hovered !== undefined && hoveredPoint !== undefined && (
              // Rendered only after a hover, so React sets these styles through the CSSOM,
              // which the nonce CSP allows; server HTML never carries a style attribute.
              <div
                className="pointer-events-none absolute top-2 z-10 rounded-lg border-[0.5px] border-white/10 bg-[#1b1b1d] px-3 py-2 text-[12px] whitespace-nowrap shadow-xl shadow-black/40"
                style={{
                  left: percent(hoveredPoint.x, WIDTH),
                  transform: `translateX(${hoveredPoint.x > WIDTH / 2 ? 'calc(-100% - 10px)' : '10px'})`,
                }}
              >
                <p className="text-white/65">{formatDateTime(new Date(hovered.t).toISOString())}</p>
                <p className="mt-1 text-[15px]">
                  <PercentChange value={hovered.value} />
                </p>
              </div>
            )}
          </div>
          <svg className="h-7 w-full overflow-visible" aria-hidden="true">
            {geometry.xTicks.map((tick) => (
              <text
                key={tick.t}
                x={percent(tick.x, WIDTH)}
                y={20}
                textAnchor="middle"
                className="fill-white/55 text-[11px]"
              >
                {geometry.xStep >= ONE_DAY || tick.t % ONE_DAY === 0
                  ? DAY.format(tick.t)
                  : TIME.format(tick.t)}
              </text>
            ))}
          </svg>
        </>
      )}
      <figcaption className="sr-only">
        Portfolio of every call with an equal stake, now{' '}
        {last === undefined ? 'not priced yet' : formatPercent(last.value)}.
      </figcaption>
    </figure>
  );
}
