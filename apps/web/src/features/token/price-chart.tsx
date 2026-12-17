'use client';

import { useState } from 'react';

import { inTimeframe, TimeframeTabs } from '@/components/timeframe';
import { formatDateTime, formatPercent, formatPrice } from '@/lib/format';
import type { Grade } from '@notchx/grading';

import { chartGeometry, priceSummary } from './price-chart-data.ts';

import type { Timeframe } from '@/components/timeframe';
import type { Candle, HistoryPoint, PricePoint } from '@/lib/api';
import type { PointerEvent } from 'react';

const WIDTH = 800;
const HEIGHT = 200;
const SCORE_DOMAIN = [0, 100] as const;
const TIME = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
});
const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const ONE_DAY = 86_400_000;
/** Up and down, as PercentChange colours them. */
const UP = '#34d399';
const DOWN = '#f87171';

interface Point {
  readonly t: number;
  readonly value: number;
  readonly at: string;
  /** The grade held then; null after the token left the universe, undefined before its first. */
  readonly grade: Grade | null | undefined;
  readonly candle?: { readonly open: number; readonly high: number; readonly low: number };
}

function tickLabel(t: number, step: number): string {
  return step >= ONE_DAY || t % ONE_DAY === 0 ? DAY.format(t) : TIME.format(t);
}

function percent(value: number, total: number): string {
  return `${String((value / total) * 100)}%`;
}

/** Where the tooltip sits beside the hovered point, kept inside the plot. */
function tooltipShift(x: number, y: number): string {
  let horizontal = '-50%';
  if (x < WIDTH * 0.2) {
    horizontal = '-10%';
  } else if (x > WIDTH * 0.8) {
    horizontal = '-90%';
  }
  const vertical = y > HEIGHT * 0.55 ? 'calc(-100% - 14px)' : '14px';
  return `translate(${horizontal}, ${vertical})`;
}

/** The hovered point: its candle or its value, and the grade then. */
function Reading({
  point,
  label,
  format,
}: {
  readonly point: Point;
  readonly label: string;
  readonly format: (value: number) => string;
}) {
  return (
    <>
      {point.candle === undefined ? (
        <p className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2 rounded-[2px] bg-[#3e71f6]" />
          <span className="text-white/65">{label}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums">{format(point.value)}</span>
        </p>
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          {(
            [
              ['Open', point.candle.open],
              ['High', point.candle.high],
              ['Low', point.candle.low],
              ['Close', point.value],
            ] as const
          ).map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="text-white/65">{name}</dt>
              <dd className="text-right font-medium tabular-nums">{format(value)}</dd>
            </div>
          ))}
        </dl>
      )}
      {point.grade !== undefined && (
        <p className="mt-1 flex items-center gap-2">
          <span aria-hidden="true" className="size-2 rounded-[2px] bg-white/30" />
          <span className="text-white/65">Grade</span>
          <span className="ml-auto pl-3 font-medium">{point.grade ?? 'Left the universe'}</span>
        </p>
      )}
    </>
  );
}

/**
 * The points one series draws: the score at each run, or the price as hourly candles when there
 * are any, else at each run.
 */
function chartPoints(
  mode: 'price' | 'score',
  {
    prices,
    candles,
    history,
  }: {
    readonly prices: readonly PricePoint[];
    readonly candles: readonly Candle[];
    readonly history: readonly HistoryPoint[];
  },
): Point[] {
  if (mode === 'score') {
    return history.toReversed().map((point) => ({
      t: Date.parse(point.asOf),
      value: point.score,
      at: point.asOf,
      grade: point.grade,
    }));
  }
  const gradeByRun = new Map(history.map((point) => [point.runId, point.grade]));
  if (candles.length === 0) {
    return prices.map((point) => ({
      t: Date.parse(point.observedAt),
      value: point.priceUsd,
      at: point.observedAt,
      grade: gradeByRun.get(point.runId) ?? null,
    }));
  }
  // NotchX records a price at every run since the first grade: a candle holds the grade of the
  // last run before it closed.
  return candles.map(({ startAt, open, high, low, close }) => {
    const run = prices.findLast((point) => Date.parse(point.observedAt) <= (startAt + 3600) * 1000);
    return {
      t: startAt * 1000,
      value: close,
      at: new Date(startAt * 1000).toISOString(),
      grade: run === undefined ? undefined : (gradeByRun.get(run.runId) ?? null),
      candle: { open, high, low },
    };
  });
}

/**
 * Price as hourly candles (or, without them, the price at each run), or the score since the first
 * grade as a smooth accent line over a filled area; round gridlines labelled on the right, an
 * average line and a tooltip.
 */
export function PriceChart({
  prices,
  candles,
  history,
}: {
  readonly prices: readonly PricePoint[];
  readonly candles: readonly Candle[];
  /** Newest first, as the API returns it. */
  readonly history: readonly HistoryPoint[];
}) {
  type Mode = 'price' | 'score';
  const [mode, setMode] = useState<Mode>('price');
  const [hover, setHover] = useState<number | null>(null);
  const [timeframe, setTimeframe] = useState<Timeframe>('all');

  const isCandles = mode === 'price' && candles.length > 1;
  const full = chartPoints(mode, { prices, candles: isCandles ? candles : [], history });
  const series = inTimeframe(full, timeframe);
  const geometry = chartGeometry(
    series,
    WIDTH,
    HEIGHT,
    mode === 'score' ? SCORE_DOMAIN : undefined,
  );
  const format = (value: number) => (mode === 'price' ? formatPrice(value) : value.toFixed(1));
  const summary = priceSummary(prices);
  const last = series.at(-1);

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
  // Each candle's body: most of its hour, with a gap to the next.
  const bodyWidth = (WIDTH / Math.max(1, series.length)) * 0.6;
  const hoveredPoint = hover === null ? undefined : geometry?.points[hover];

  return (
    <figure>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[13px] text-white/65">
            {mode === 'price' ? 'Price (USD)' : 'NotchX score'}
          </p>
          <p className="display mt-1 text-[2.375rem] leading-[2.75rem] font-normal tabular-nums">
            {last === undefined ? '—' : format(last.value)}
            {mode === 'score' && <span className="text-white/65"> /100</span>}
          </p>
          {mode === 'price' && summary !== null && (
            <p className="mt-1 text-[13px] text-white/65">
              {formatPercent(summary.changePercent)} since the first grade · worst fall{' '}
              {formatPercent(summary.worstFallPercent)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <TimeframeTabs
            value={timeframe}
            onChange={(value) => {
              setTimeframe(value);
              setHover(null);
            }}
          />
          <div
            role="group"
            aria-label="Series"
            className="flex rounded-lg bg-white/5 p-0.5 text-[13px]"
          >
            {(['price', 'score'] as const).map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={mode === item}
                onClick={() => {
                  setMode(item);
                  setHover(null);
                }}
                className={`rounded-md px-2.5 py-1 capitalize transition focus-visible:outline-2 focus-visible:outline-white ${
                  mode === item ? 'bg-white/10 text-white' : 'text-white/80 hover:text-white'
                }`}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      </div>

      {geometry === null ? (
        <p className="mt-8 grid h-48 place-items-center rounded border border-white/[0.07] bg-white/[0.04] text-[13px] text-white/55">
          {full.length < 2
            ? 'Not enough history yet: the chart starts after two runs.'
            : 'No runs in this range yet.'}
        </p>
      ) : (
        <>
          <div
            className="relative mt-8 h-48 touch-none rounded border border-white/[0.07] bg-white/[0.08]"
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
                <linearGradient id="chart-area" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#3e71f6" stopOpacity={0.3} />
                  <stop offset="1" stopColor="#3e71f6" stopOpacity={0.04} />
                </linearGradient>
              </defs>
              {geometry.yTicks.map((tick) => (
                <line
                  key={tick.value}
                  x1={0}
                  x2={WIDTH}
                  y1={tick.y}
                  y2={tick.y}
                  className="stroke-white/[0.07]"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {!isCandles && <path d={geometry.area} fill="url(#chart-area)" />}
              <line
                x1={0}
                x2={WIDTH}
                y1={geometry.average.y}
                y2={geometry.average.y}
                className="stroke-[#3e71f6]/60"
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
              />
              {isCandles ? (
                geometry.candles.map((candle) => (
                  <g key={candle.x} fill={candle.isUp ? UP : DOWN} stroke={candle.isUp ? UP : DOWN}>
                    <line
                      x1={candle.x}
                      x2={candle.x}
                      y1={candle.high}
                      y2={candle.low}
                      vectorEffect="non-scaling-stroke"
                    />
                    <rect
                      x={candle.x - bodyWidth / 2}
                      width={bodyWidth}
                      y={Math.min(candle.open, candle.close)}
                      height={Math.max(Math.abs(candle.open - candle.close), 0.75)}
                      stroke="none"
                    />
                  </g>
                ))
              ) : (
                <path
                  d={geometry.line}
                  fill="none"
                  stroke="#3e71f6"
                  strokeWidth={1.25}
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </svg>
            {/* Labels and the marker use percentages, so they keep their shape at any width. */}
            <svg
              className="pointer-events-none absolute inset-0 size-full overflow-visible"
              aria-hidden="true"
            >
              {geometry.yTicks.slice(0, -1).map((tick) => (
                <text
                  key={tick.value}
                  x="100%"
                  y={percent(tick.y, HEIGHT)}
                  dx={-8}
                  dy={tick.y >= HEIGHT ? -6 : 0}
                  textAnchor="end"
                  dominantBaseline="middle"
                  className="fill-white/65 text-[11px] tabular-nums"
                >
                  {mode === 'score' ? String(tick.value) : format(tick.value)}
                </text>
              ))}
              <g transform="translate(8 -10)">
                <rect
                  y={percent(geometry.average.y, HEIGHT)}
                  width={format(geometry.average.value).length * 6.4 + 34}
                  height={20}
                  rx={6}
                  className="fill-[#1b1b1d]"
                />
                <text
                  x={8}
                  y={percent(geometry.average.y, HEIGHT)}
                  dy={14}
                  className="fill-white/90 text-[11px] tabular-nums"
                >
                  Avg {format(geometry.average.value)}
                </text>
              </g>
              {hoveredPoint !== undefined && (
                <circle
                  cx={percent(hoveredPoint.x, WIDTH)}
                  cy={percent(hoveredPoint.y, HEIGHT)}
                  r={5}
                  className="fill-panel stroke-[#3e71f6]"
                  strokeWidth={1.5}
                />
              )}
            </svg>
            {hovered !== undefined && hoveredPoint !== undefined && (
              // Rendered only after a hover, so React sets these styles through the CSSOM,
              // which the nonce CSP allows; server HTML never carries a style attribute.
              <div
                className="pointer-events-none absolute z-10 min-w-44 rounded-lg border-[0.5px] border-white/10 bg-[#1b1b1d] px-3 py-2 text-[12px] shadow-xl shadow-black/40"
                style={{
                  left: percent(hoveredPoint.x, WIDTH),
                  top: percent(hoveredPoint.y, HEIGHT),
                  transform: tooltipShift(hoveredPoint.x, hoveredPoint.y),
                }}
              >
                <p className="text-white/95">{formatDateTime(hovered.at)}</p>
                <div className="my-1.5 h-px bg-white/[0.08]" />
                <Reading
                  point={hovered}
                  label={mode === 'price' ? 'Price' : 'Score'}
                  format={format}
                />
              </div>
            )}
          </div>
          <svg className="h-7 w-full overflow-visible" aria-hidden="true">
            {geometry.xTicks.map((tick) => (
              <g key={tick.t}>
                <line
                  x1={percent(tick.x, WIDTH)}
                  x2={percent(tick.x, WIDTH)}
                  y1={0}
                  y2={5}
                  className="stroke-white/20"
                />
                <text
                  x={percent(tick.x, WIDTH)}
                  y={20}
                  textAnchor="middle"
                  className="fill-white/65 text-[11px]"
                >
                  {tickLabel(tick.t, geometry.xStep)}
                </text>
              </g>
            ))}
          </svg>
        </>
      )}
      <figcaption className="sr-only">
        {mode === 'price' ? 'Hourly price' : 'NotchX score'}
        {summary !== null &&
          `: ${formatPercent(summary.changePercent)}, worst fall ${formatPercent(summary.worstFallPercent)}`}
        .
      </figcaption>
    </figure>
  );
}
