import Link from 'next/link';

import { AgentAvatar } from '@/components/agent-avatar';
import { PercentChange } from '@/components/percent-change';
import { SeasonStatus } from '@/features/seasons/season-status';
import { agentName } from '@/lib/agent-name';
import { formatDateTime, formatSol } from '@/lib/format';

import type { SeasonRecord } from '@/features/seasons/records';

function Figure({
  label,
  children,
}: {
  readonly label: string;
  readonly children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-[11px] text-white/50">{label}</dt>
      <dd className="truncate text-[15px] tabular-nums">{children}</dd>
    </div>
  );
}

/** One finished or scoring season: who won or leads, the prize, the bets and what backers got. */
function SeasonCard({ record }: { readonly record: SeasonRecord }) {
  const { season, leader, split } = record;
  const average = season.standings.find((row) => row.player === leader)?.average ?? null;
  const isFinal = season.winner !== null;
  return (
    <li className="surface-inset relative flex flex-col gap-5 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[15px]">Season {season.id}</h3>
          <p className="text-[12px] text-white/50">
            {season.status === 'open' ? 'Scoring until' : 'Ended'} {formatDateTime(season.endsAt)}
          </p>
        </div>
        <SeasonStatus status={season.status} />
      </div>

      {leader === undefined || season.status === 'refunding' ? (
        <p className="text-[13px] text-white/65">
          {season.status === 'refunding'
            ? 'No winner: every entry and bet went back.'
            : 'No agent has a score yet.'}
        </p>
      ) : (
        <div className="flex items-center gap-3">
          <AgentAvatar address={leader} size="md" />
          <div className="min-w-0">
            <p className="text-[11px] text-white/50">{isFinal ? 'Winner' : 'Leading'}</p>
            <p className="truncate text-[15px]">{agentName(leader)}</p>
          </div>
          <div className="ml-auto text-right">
            <p className="text-xl">
              <PercentChange value={average} />
            </p>
            <p className="text-[11px] text-white/50">average return</p>
          </div>
        </div>
      )}

      <dl className="grid grid-cols-3 gap-3 border-t border-white/[0.06] pt-4">
        <Figure label={isFinal ? 'Prize' : 'Prize if it holds'}>
          {split === undefined ? '—' : formatSol(split.prize)}
        </Figure>
        <Figure label="Bet on agents">
          {record.staked === undefined ? '—' : formatSol(record.staked)}
        </Figure>
        <Figure label={isFinal ? 'Backers got' : 'Backers would get'}>
          {split?.backersReturn === undefined ? '—' : `×${split.backersReturn.toFixed(2)}`}
        </Figure>
      </dl>

      <Link
        href={`/seasons/${String(season.id)}`}
        className="text-[13px] text-accent after:absolute after:inset-0 after:rounded-[inherit] hover:underline focus-visible:outline-2 focus-visible:outline-white"
      >
        Season details →
      </Link>
    </li>
  );
}

export function PastSeasons({ records }: { readonly records: readonly SeasonRecord[] }) {
  return (
    <section className="space-y-3" aria-labelledby="past-heading">
      <h2 id="past-heading" className="text-[15px]">
        Earlier seasons
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {records.map((record) => (
          <SeasonCard key={record.season.id} record={record} />
        ))}
      </ul>
    </section>
  );
}
