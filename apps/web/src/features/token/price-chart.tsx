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
      <p className="text-sm text-zinc-500">
        Not enough price history yet. A point is added every hour.
      </p>
    );
  }
  const held = GRADE_ORDER.filter((grade) => data.bands.some((band) => band.grade === grade));
  const hasLeft = data.bands.some((band) => band.grade === null);
  const summary = `${formatPercent(data.changePercent)} since ${formatDateTime(data.first.observedAt)}; worst fall ${formatPercent(data.worstFallPercent)}.`;

  return (
    <figure className="space-y-2">
      <div className="relative">
        <svg
          viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
          preserveAspectRatio="none"
          className="h-48 w-full rounded-xl border border-white/10"
          role="img"
          aria-label={`Price ${summary}`}
        >
          {data.bands.map((band) => (
            <rect
              key={band.x}
              x={band.x}
              width={band.width}
              height={HEIGHT}
              className={band.grade === null ? LEFT_FILL : gradeClasses(band.grade).fill}
              fillOpacity={band.grade === null ? 0.1 : 0.16}
            />
          ))}
          <path
            d={data.path}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
            className="text-white"
          />
        </svg>
        <span className="absolute top-2 right-3 rounded bg-black/70 px-1 font-mono text-[11px] text-zinc-400">
          {formatPrice(data.high)}
        </span>
        <span className="absolute right-3 bottom-2 rounded bg-black/70 px-1 font-mono text-[11px] text-zinc-400">
          {formatPrice(data.low)}
        </span>
      </div>
      <div className="flex justify-between text-xs text-zinc-500">
        <span>{formatDateTime(data.first.observedAt)}</span>
        <span>{formatDateTime(data.last.observedAt)}</span>
      </div>
      <figcaption className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className="text-zinc-300">Price {summary}</span>
        <ul className="flex flex-wrap gap-3 text-xs text-zinc-400">
          {held.map((grade) => (
            <li key={grade} className="flex items-center gap-1.5">
              <Swatch className={gradeClasses(grade).fill} />
              {grade}
            </li>
          ))}
          {hasLeft && (
            <li className="flex items-center gap-1.5">
              <Swatch className={LEFT_FILL} />
              Left the universe
            </li>
          )}
        </ul>
      </figcaption>
    </figure>
  );
}
