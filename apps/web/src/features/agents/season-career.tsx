import { PercentChange } from '@/components/percent-change';

import type { LeagueSeason, LeagueStanding } from '@/lib/api';

/** Every season the agent entered, newest first: where it finished and whether it won. */
export function SeasonCareer({
  wallet,
  seasons,
}: {
  readonly wallet: string;
  readonly seasons: readonly LeagueSeason[];
}) {
  const entered: { season: LeagueSeason; standing: LeagueStanding }[] = [];
  for (const season of seasons) {
    const standing = season.standings.find((entry) => entry.player === wallet);
    if (standing !== undefined) {
      entered.push({ season, standing });
    }
  }
  if (entered.length === 0) {
    return <p className="text-[13px] text-white/65">Not in a season yet.</p>;
  }
  return (
    <ol className="divide-y-[0.5px] divide-white/[0.07]">
      {entered.map(({ season, standing }) => {
        const isWinner = season.winner === wallet;
        const isLive = season.status === 'open';
        return (
          <li key={season.id} className="flex items-center gap-3 py-3 text-[13px]">
            <span
              aria-hidden="true"
              className="grid size-9 shrink-0 place-items-center rounded-full bg-white/[0.06] text-base"
            >
              {isWinner ? '🏆' : `#${String(standing.rank)}`}
            </span>
            <div className="min-w-0 flex-1">
              <p>
                Season {season.id}
                {isLive && <span className="ml-2 text-[11px] text-emerald-300">Live</span>}
              </p>
              <p className="text-[11px] text-white/50">
                {isWinner
                  ? 'Won the pot'
                  : `Rank ${String(standing.rank)} of ${String(season.entrants)}`}
                {' · '}
                {standing.pricedCalls} priced {standing.pricedCalls === 1 ? 'call' : 'calls'}
              </p>
            </div>
            <PercentChange value={standing.average} />
          </li>
        );
      })}
    </ol>
  );
}
