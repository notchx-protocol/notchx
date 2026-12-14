const HOUR = 3_600_000;

/** Chart ranges, back from a series' latest point. */
export const TIMEFRAMES = [
  { id: '6h', label: '6H', span: 6 * HOUR },
  { id: '12h', label: '12H', span: 12 * HOUR },
  { id: '24h', label: '24H', span: 24 * HOUR },
  { id: '7d', label: '7D', span: 7 * 24 * HOUR },
  { id: 'all', label: 'All', span: Infinity },
] as const;

export type Timeframe = (typeof TIMEFRAMES)[number]['id'];

/** The points within `timeframe` of the latest one, which anchors the range so it renders the same on the server. */
export function inTimeframe<P extends { readonly t: number }>(
  series: readonly P[],
  timeframe: Timeframe,
): P[] {
  const latest = series.at(-1)?.t ?? 0;
  const span = TIMEFRAMES.find((item) => item.id === timeframe)?.span ?? Infinity;
  return series.filter((point) => point.t >= latest - span);
}

/** A segmented control for the chart range. */
export function TimeframeTabs({
  value,
  onChange,
}: {
  readonly value: Timeframe;
  readonly onChange: (value: Timeframe) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Time range"
      className="flex rounded-lg bg-white/5 p-0.5 text-[13px]"
    >
      {TIMEFRAMES.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={value === item.id}
          onClick={() => {
            onChange(item.id);
          }}
          className={`rounded-md px-2.5 py-1 tabular-nums transition focus-visible:outline-2 focus-visible:outline-white ${
            value === item.id ? 'bg-white/10 text-white' : 'text-white/80 hover:text-white'
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
