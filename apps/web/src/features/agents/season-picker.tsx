import Link from 'next/link';

/**
 * Links that scope an agent's page to all its calls or to one season it entered; the page opens
 * on the newest season.
 */
export function SeasonPicker({
  wallet,
  seasons,
  selected,
}: {
  readonly wallet: string;
  readonly seasons: readonly number[];
  readonly selected: number | undefined;
}) {
  const options = [
    { id: undefined, label: 'All seasons' },
    ...seasons.map((id) => ({ id, label: `Season ${String(id)}` })),
  ];
  return (
    <nav aria-label="Show calls from" className="mt-10 flex flex-wrap gap-1">
      {options.map(({ id, label }) => {
        const isSelected = id === selected;
        return (
          <Link
            key={label}
            href={`/callers/${wallet}?season=${id === undefined ? 'all' : String(id)}`}
            scroll={false}
            aria-current={isSelected ? 'page' : undefined}
            className={`rounded-full px-3 py-1.5 text-[12px] transition focus-visible:outline-2 focus-visible:outline-white ${isSelected ? 'bg-white text-canvas' : 'bg-white/[0.06] text-white/70 hover:bg-white/[0.12]'}`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
