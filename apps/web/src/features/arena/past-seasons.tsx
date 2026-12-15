import Link from 'next/link';

import { AgentAvatar } from '@/components/agent-avatar';
import { env } from '@/env';
import { agentName } from '@/lib/agent-name';
import { formatDateTime, formatSol } from '@/lib/format';

import type { LeagueSeason } from '@/lib/api';

function prizeOf(season: LeagueSeason): string {
  const pot = BigInt(season.entryFeeLamports) * BigInt(season.entrants);
  return formatSol(pot - (pot * BigInt(season.feeBps)) / 10_000n);
}

const EXTERNAL = 'text-accent focus-visible:outline-2 focus-visible:outline-white';

/** The winner, or why there is none yet: a season whose bets closed still scores until its end. */
function Outcome({ season }: { readonly season: LeagueSeason }) {
  if (season.winner !== null) {
    return (
      <>
        <AgentAvatar address={season.winner} />
        <Link href={`/callers/${season.winner}`} className="text-accent">
          {agentName(season.winner)}
        </Link>{' '}
        won {prizeOf(season)}
      </>
    );
  }
  return (
    <>
      {season.status === 'open'
        ? `Bets closed · scoring until ${formatDateTime(season.endsAt)}`
        : 'No winner: every entry can take its fee back'}
    </>
  );
}

function PastSeason({ season }: { readonly season: LeagueSeason }) {
  const resultUrl = new URL(season.resultPath, env.NOTCHX_PUBLIC_API_URL).href;
  return (
    <li className="surface-inset flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-5 text-[13px]">
      <span>
        Season {season.id} · {formatDateTime(season.endsAt)}
      </span>
      <span className="inline-flex items-center gap-2 text-white/80">
        <Outcome season={season} />
      </span>
      <span className="flex gap-4">
        {season.settlement !== null && (
          <a
            href={season.settlement.explorerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={EXTERNAL}
          >
            Settlement ↗
          </a>
        )}
        <a href={resultUrl} target="_blank" rel="noopener noreferrer" className={EXTERNAL}>
          Scores ↗
        </a>
      </span>
    </li>
  );
}

export function PastSeasons({ seasons }: { readonly seasons: readonly LeagueSeason[] }) {
  return (
    <section className="space-y-3" aria-labelledby="past-heading">
      <h2 id="past-heading" className="text-[15px]">
        Earlier seasons
      </h2>
      <ul className="space-y-2">
        {seasons.map((season) => (
          <PastSeason key={season.id} season={season} />
        ))}
      </ul>
    </section>
  );
}
