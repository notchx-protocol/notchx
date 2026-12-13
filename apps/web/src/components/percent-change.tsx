import { formatPercent } from '@/lib/format';

/** A price change in percent points, green when up and red when down, as displayed (0.1 steps). */
export function PercentChange({ value = null }: { readonly value?: number | null | undefined }) {
  const shown = value === null ? 0 : Math.round(value * 10) / 10;
  let tone = 'text-white/80';
  if (shown > 0) {
    tone = 'text-emerald-300';
  } else if (shown < 0) {
    tone = 'text-red-300';
  }
  return <span className={`tabular-nums ${tone}`}>{formatPercent(value)}</span>;
}
