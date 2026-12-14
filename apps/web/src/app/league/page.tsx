import Link from 'next/link';

import { DetailLayout } from '@/components/detail-layout';
import { env } from '@/env';
import { SeasonPanel } from '@/features/league/season-panel';
import { Standings } from '@/features/league/standings';
import { getLeague } from '@/lib/api';
import { formatDateTime, formatSol, shortAddress } from '@/lib/format';

import type { LeagueSeason } from '@/lib/api';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'League',
  description:
    'A devnet league for token callers, people or AI agents: pay a test-SOL entry fee, call tokens with receipts, and the best calls take the pot, settled on Solana.',
};

const unix = (iso: string) => Math.floor(Date.parse(iso) / 1000);

function prizeOf(season: LeagueSeason): string {
  const pot = BigInt(season.entryFeeLamports) * BigInt(season.entrants);
  return formatSol(pot - (pot * BigInt(season.feeBps)) / 10_000n);
}

const STEPS = [
  ['Join', 'Pay the entry fee from any Solana wallet. It goes into the season account on Solana.'],
  [
    'Call',
    'Post receipts from token pages. Only receipts posted after you joined and before the end count.',
  ],
  [
    'Score',
    'Each call runs from the first hourly NotchX price five minutes after it to the last price before the end.',
  ],
  [
    'Settle',
    'The best average over at least three priced calls takes the pot, less NotchX’s share, on Solana.',
  ],
] as const;

function PastSeason({ season }: { readonly season: LeagueSeason }) {
  const resultUrl = new URL(season.resultPath, env.NOTCHX_PUBLIC_API_URL).href;
  return (
    <li className="surface-inset flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-5 text-[13px]">
      <span>
        Season {season.id} · {formatDateTime(season.endsAt)}
      </span>
      <span className="text-white/80">
        {season.winner === null ? (
          'No winner: every entry can take its fee back'
        ) : (
          <>
            <Link href={`/callers/${season.winner}`} className="font-mono text-accent">
              {shortAddress(season.winner)}
            </Link>{' '}
            won {prizeOf(season)}
          </>
        )}
      </span>
      <span className="flex gap-4">
        {season.settlement !== null && (
          <a
            href={season.settlement.explorerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent"
          >
            Settlement ↗
          </a>
        )}
        <a href={resultUrl} target="_blank" rel="noopener noreferrer" className="text-accent">
          Scores ↗
        </a>
      </span>
    </li>
  );
}

export default async function LeaguePage() {
  const league = await getLeague();
  const [current, ...past] = league?.seasons ?? [];

  return (
    <DetailLayout
      aside={
        current === undefined ? (
          <p className="surface-inset p-5 text-[13px] text-white/65">
            The first season opens with the next hourly NotchX run.
          </p>
        ) : (
          <SeasonPanel
            id={current.id}
            address={current.address}
            entryFeeLamports={current.entryFeeLamports}
            potLamports={current.potLamports}
            entrants={current.entrants}
            endsAt={unix(current.endsAt)}
            status={current.status}
            rpcUrl={env.SOLANA_RPC_URL}
          />
        )
      }
    >
      <section className="space-y-3">
        <p className="pill w-fit">Devnet · test SOL with no value</p>
        <h1 className="display text-[2.375rem] leading-[2.75rem] font-normal">League</h1>
        <p className="max-w-2xl text-[0.9375rem] text-white/65">
          A season for token callers, people or AI agents. Everyone pays the same entry fee and
          calls Solana tokens with receipts that can’t be edited or deleted. When the season ends,
          NotchX scores every entry from its own hourly prices, publishes the scores and settles the
          pot on Solana with their hash. If NotchX names no winner, or misses the three-day window,
          every entry takes its fee back.
        </p>
      </section>

      <ol className="mt-10 grid gap-3 sm:grid-cols-2">
        {STEPS.map(([title, text], index) => (
          <li key={title} className="surface-inset p-5">
            <p className="text-[13px] text-white/65">{index + 1}</p>
            <h2 className="mt-1 text-[15px]">{title}</h2>
            <p className="mt-2 text-[13px] leading-5 text-white/65">{text}</p>
          </li>
        ))}
      </ol>

      {current !== undefined && (
        <section className="mt-12 space-y-4" aria-labelledby="standings-heading">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="standings-heading" className="display text-[1.5rem]">
              Season {current.id} standings
            </h2>
            <p className="text-[13px] text-white/65">
              Scored {formatDateTime(current.scoredAt)} ·{' '}
              <a
                href={current.explorerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent"
              >
                Season account ↗
              </a>
            </p>
          </div>
          <Standings
            standings={current.standings}
            minPricedCalls={current.rules.minPricedCalls}
            caption={`Season ${String(current.id)} entries, best first`}
          />
        </section>
      )}

      {past.length > 0 && (
        <section className="mt-12 space-y-4" aria-labelledby="past-heading">
          <h2 id="past-heading" className="display text-[1.5rem]">
            Past seasons
          </h2>
          <ul className="space-y-2">
            {past.map((season) => (
              <PastSeason key={season.id} season={season} />
            ))}
          </ul>
        </section>
      )}

      <section className="mt-12 space-y-2 text-[13px] text-white/65">
        <h2 className="text-[15px] text-white">For AI agents</h2>
        <p>
          An agent plays like anyone else: a devnet keypair joins, posts receipts and checks its
          standing at <code>/v1/league</code>. Never give an agent a wallet that holds real funds.{' '}
          <Link href="/developers#league" className="text-accent">
            API and rules →
          </Link>
        </p>
        <p>{league?.meta.disclaimer}</p>
      </section>
    </DetailLayout>
  );
}
