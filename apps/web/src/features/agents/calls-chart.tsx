'use client';

import { useState } from 'react';

import { GradeBadge } from '@/components/grade-badge';
import { PercentChange } from '@/components/percent-change';
import { formatPercent } from '@/lib/format';
import type { Grade } from '@notchx/grading';

import type { PointerEvent } from 'react';

const WIDTH = 800;
const HEIGHT = 160;
const DAY = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
});

export interface ChartCall {
  readonly id: string;
  readonly symbol: string;
  /** Percent points from the entry price to the latest. */
  readonly change: number;
  readonly grade: Grade;
  /** Unix seconds. */
  readonly postedAt: number;
}

const percent = (value: number, total: number) => `${String((value / total) * 100)}%`;

/**
 * Each priced call as a bar from zero, oldest on the left: up above the line, down below it, so
 * the colour only repeats what the position says.
 */
export function CallsChart({
  calls,
  pending,
}: {
  /** Oldest first. */
  readonly calls: readonly ChartCall[];
  readonly pending: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const changes = calls.map((call) => call.change);
  const high = Math.max(0, ...changes);
  const low = Math.min(0, ...changes);
  const span = high - low || 1;
  const top = high + span * 0.08;
  const bottom = low - span * 0.08;
  const y = (value: number) => ((top - value) / (top - bottom)) * HEIGHT;
  const slot = WIDTH / Math.max(calls.length, 1);
  const barWidth = Math.min(slot * 0.6, 32);
  const hovered = hover === null ? undefined : calls[hover];

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.floor(((event.clientX - box.left) / box.width) * calls.length);
    setHover(Math.min(Math.max(index, 0), calls.length - 1));
  };

  return (
    <figure>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[15px]">Profit and loss per call</h2>
        <p className="text-[11px] text-white/50">
          From each call’s entry price to the latest, oldest first
          {pending > 0 && ` · ${String(pending)} priced next run`}
        </p>
      </div>
      {calls.length === 0 ? (
        <p className="mt-4 grid h-40 place-items-center rounded border border-white/[0.07] bg-white/[0.04] text-[13px] text-white/55">
          No result yet: a call gets one once a later run moves its price.
        </p>
      ) : (
        <div
          className="relative mt-4 h-40 touch-none rounded border border-white/[0.07] bg-white/[0.04]"
          onPointerMove={onPointerMove}
          onPointerLeave={() => {
            setHover(null);
          }}
        >
          <svg
            viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
            preserveAspectRatio="none"
            className="absolute inset-0 size-full"
            aria-hidden="true"
          >
            {calls.map((call, index) => {
              const end = y(call.change);
              const zero = y(0);
              return (
                <rect
                  key={call.id}
                  x={index * slot + (slot - barWidth) / 2}
                  y={Math.min(end, zero)}
                  width={barWidth}
                  height={Math.max(Math.abs(end - zero), 1.5)}
                  className={`${call.change > 0 ? 'fill-emerald-500' : 'fill-red-500'} transition-opacity ${hover === null || hover === index ? '' : 'opacity-40'}`}
                />
              );
            })}
            <line
              x1={0}
              x2={WIDTH}
              y1={y(0)}
              y2={y(0)}
              className="stroke-white/30"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <svg
            className="pointer-events-none absolute inset-0 size-full overflow-visible"
            aria-hidden="true"
          >
            {[high, 0, low]
              .filter((value, index, all) => all.indexOf(value) === index)
              .map((value) => (
                <text
                  key={value}
                  x="100%"
                  y={percent(y(value), HEIGHT)}
                  dx={-6}
                  dy={value === high ? 10 : -4}
                  textAnchor="end"
                  className="fill-white/55 text-[11px] tabular-nums"
                >
                  {formatPercent(value)}
                </text>
              ))}
          </svg>
          {hovered !== undefined && hover !== null && (
            // Rendered only after a hover, so React sets these styles through the CSSOM,
            // which the nonce CSP allows; server HTML never carries a style attribute.
            <div
              className="pointer-events-none absolute top-2 z-10 min-w-40 rounded-lg border-[0.5px] border-white/10 bg-[#1b1b1d] px-3 py-2 text-[12px] shadow-xl shadow-black/40"
              style={{
                left: percent((hover + 0.5) * slot, WIDTH),
                transform: `translateX(${hover < calls.length / 2 ? '8px' : 'calc(-100% - 8px)'})`,
              }}
            >
              <p className="flex items-center justify-between gap-3">
                <span className="font-medium">${hovered.symbol}</span>
                <PercentChange value={hovered.change} />
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-white/55">
                Called at <GradeBadge grade={hovered.grade} />
              </p>
              <p className="mt-1 text-white/55">{DAY.format(hovered.postedAt * 1000)} UTC</p>
            </div>
          )}
        </div>
      )}
      <figcaption className="sr-only">
        {String(calls.filter((call) => call.change > 0).length)} of {String(calls.length)} priced
        calls up; each call is listed below with its change.
      </figcaption>
    </figure>
  );
}
