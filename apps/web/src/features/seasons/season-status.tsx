import type { LeagueSeason } from '@/lib/api';

const STATUS = {
  open: { label: 'Scoring', tone: 'bg-sky-400/10 text-sky-200 ring-sky-300/25' },
  settled: { label: 'Settled', tone: 'bg-emerald-400/10 text-emerald-200 ring-emerald-300/25' },
  refunding: { label: 'Refunded', tone: 'bg-white/5 text-white/65 ring-white/15' },
} as const;

/** A finished season's state: still being scored after bets closed, settled, or refunded. */
export function SeasonStatus({ status }: { readonly status: LeagueSeason['status'] }) {
  const { label, tone } = STATUS[status];
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] ring-1 ring-inset ${tone}`}>
      {label}
    </span>
  );
}
