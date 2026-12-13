import { formatDateTime, formatPercent, formatPrice } from '@/lib/format';
import { GRADE_ORDER, gradeClasses } from '@/lib/grades';

import { priceChartData } from './price-chart-data.ts';

import type { HistoryPoint, PricePoint } from '@/lib/api';

const WIDTH = 800;
const HEIGHT = 200;
const LEFT_FILL = 'fill-zinc-500';

function Swatch({ className }: { readonly className: string }) {
  return (
    <svg viewBox="0 0 10 10" className="size-2.5" aria-hidden="true">
      <rect width="10" height="10" rx="2" className={className} fillOpacity={0.6} />
    </svg>
  );
}

/** Hourly price over bands colored by the grade held in each run. Server-rendered SVG. */
export function PriceChart({
  prices,
  history,
}: {
  readonly prices: readonly PricePoint[];
  readonly history: readonly HistoryPoint[];
}) {
  const data = priceChartData(prices, history, WIDTH, HEIGHT);
  if (data === null) {
    return (
      <p className="text-[13px] text-white/50">
        Not enough price history yet. A point is added every hour.
      </p>
    );
  }
  const held = GRADE_ORDER.filter((grade) => data.bands.some((band) => band.grade === grade));
  const hasLeft = data.bands.some((band) => band.grade === null);
  const summary = `${formatPercent(data.changePercent)} since ${formatDateTime(data.first.observedAt)}; worst fall ${formatPercent(data.worstFallPercent)}.`;

  return (
    <figure className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[13px] text-white/65">Price (USD)</p>
          <p className="display mt-1 text-[2.375rem] leading-[2.75rem] font-normal tabular-nums">
            {formatPrice(data.last.priceUsd)}
          </p>
        </div>
        <ul className="flex flex-wrap items-center gap-1 rounded-lg bg-white/5 p-1 text-[11px] text-white/65">
          {held.map((grade) => (
            <li key={grade} className="flex items-center gap-1.5 rounded-md px-2 py-1">
              <Swatch className={gradeClasses(grade).fill} />
              {grade}
            </li>
          ))}
          {hasLeft && (
            <li className="flex items-center gap-1.5 rounded-md px-2 py-1">
              <Swatch className={LEFT_FILL} />
              Left the universe
            </li>
          )}
        </ul>
      </div>
      <div className="relative">
        <svg
          viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
          preserveAspectRatio="none"
          className="h-60 w-full overflow-visible"
          role="img"
          aria-label={`Price ${summary}`}
        >
          <defs>
            <linearGradient id="price-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#2973ff" stopOpacity={0.28} />
              <stop offset="1" stopColor="#2973ff" stopOpacity={0} />
            </linearGradient>
          </defs>
          {data.bands.map((band) => (
            <rect
              key={band.x}
              x={band.x}
              width={band.width}
              height={HEIGHT}
              className={band.grade === null ? LEFT_FILL : gradeClasses(band.grade).fill}
              fillOpacity={band.grade === null ? 0.04 : 0.05}
            />
          ))}
          <path d={data.area} fill="url(#price-area)" />
          <path
            d={data.path}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
            className="text-accent"
          />
        </svg>
        <span className="absolute top-1 right-2 text-[11px] text-white/55 tabular-nums">
          {formatPrice(data.high)}
        </span>
        <span className="absolute right-2 bottom-1 text-[11px] text-white/55 tabular-nums">
          {formatPrice(data.low)}
        </span>
      </div>
      <div className="flex justify-between text-[11px] text-white/45">
        <span>{formatDateTime(data.first.observedAt)}</span>
        <span>{formatDateTime(data.last.observedAt)}</span>
      </div>
      <figcaption className="text-[13px] text-white/65">Price {summary}</figcaption>
    </figure>
  );
}
