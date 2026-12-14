import { chartGeometry } from '@/features/token/price-chart-data';

import { portfolioDomain, trendColor } from './portfolio.ts';

import type { SeriesPoint } from '@/features/token/price-chart-data';

const WIDTH = 200;
const HEIGHT = 40;

/** A portfolio at a glance: its line over a dashed zero, without axes or hover. */
export function Sparkline({ series }: { readonly series: readonly SeriesPoint[] }) {
  const [low, high] = portfolioDomain(series.map((point) => point.value));
  const geometry = chartGeometry(series, WIDTH, HEIGHT, [low, high]);
  const zero = HEIGHT - (-low / (high - low)) * HEIGHT;
  return (
    <svg
      viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
      preserveAspectRatio="none"
      className="h-10 w-full overflow-visible"
      aria-hidden="true"
    >
      <line
        x1={0}
        x2={WIDTH}
        y1={zero}
        y2={zero}
        className="stroke-white/20"
        strokeDasharray="3 3"
        vectorEffect="non-scaling-stroke"
      />
      {geometry !== null && (
        <path
          d={geometry.line}
          fill="none"
          stroke={trendColor(series.at(-1)?.value)}
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}
