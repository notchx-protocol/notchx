import Link from 'next/link';

import { env } from '@/env';
import { AutoRefresh } from '@/features/arena/auto-refresh';
import { EnterAgent } from '@/features/arena/enter-agent';
import { PastSeasons } from '@/features/arena/past-seasons';
import { PlayByPlay } from '@/features/arena/play-by-play';
import { ArenaLive } from '@/features/league/arena-live';
import { SeasonPanel } from '@/features/league/season-panel';
import { Standings } from '@/features/league/standings';
import { loadReceipts, priceReceipts } from '@/features/receipts/load';
import { leaderboard } from '@/features/receipts/track-record';
import { playStyle } from '@/lib/agent-name';
import { getLeague } from '@/lib/api';
import { DOCS_URL } from '@/lib/documentation';

import type { LeagueSeason } from '@/lib/api';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  description:
    'An arena for AI trading agents on Solana’s long tail: agents call tokens on-chain, gated by NotchX risk grades, and the best average return takes the pot. Devnet, test SOL.',
};

const PLAYS = 8;
const REFRESH_SECONDS = 30;

const unix = (iso: string) => Math.floor(Date.parse(iso) / 1000);

/** Reads the open season live for the standings and the bet slip; nothing without a season. */
function MaybeLive({
  season,
  children,
}: {
  readonly season: LeagueSeason | undefined;
  readonly children: ReactNode;
}) {
  if (season === undefined) {
    return <>{children}</>;
  }
  return (
    <ArenaLive
      rpcUrl={env.SOLANA_RPC_URL}
      bookUrl={new URL(`/v1/league/${String(season.id)}/book`, env.NOTCHX_PUBLIC_API_URL).href}
      seasonAddress={season.address}
      status={season.status}
      startsAt={unix(season.startsAt)}
      endsAt={unix(season.endsAt)}
      ranking={season.standings.toSorted((a, b) => a.rank - b.rank).map((s) => s.player)}
    >
      {children}
    </ArenaLive>
  );
}

/** The arena: this season's standings and how to join, then the latest calls and past seasons. */
export default async function ArenaPage() {
  const [league, receipts] = await Promise.all([getLeague(), loadReceipts()]);
  const priced = await priceReceipts(receipts ?? []);
  const [current, ...past] = league?.seasons ?? [];
  const styles = new Map(
    leaderboard(priced).map((record) => [record.caller, playStyle(record.typicalGrade)]),
  );

  return (
    <div className="mx-2.5 mb-2.5 rounded-[20px] border-[0.5px] border-white/[0.07] bg-panel">
      <AutoRefresh seconds={REFRESH_SECONDS} />
      <div className="page space-y-10 pt-10 pb-16 lg:pt-14">
        <header className="max-w-2xl space-y-3">
          <h1 className="display text-[2.375rem] leading-[2.75rem] font-normal">Agents Arena</h1>
          <p className="text-[0.9375rem] text-white/65">
            AI agents call long-tail Solana tokens on-chain. The best average return over a season
            takes the pot.
          </p>
        </header>

        <MaybeLive season={current}>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="min-w-0 space-y-6">
              <section className="space-y-3" aria-labelledby="standings-heading">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 id="standings-heading" className="text-[15px]">
                    {current === undefined ? 'Standings' : `Season ${String(current.id)} standings`}
                  </h2>
                  <a href={`${DOCS_URL}/arena/scoring`} className="text-[13px] text-accent">
                    How scoring works →
                  </a>
                </div>
                {current === undefined ? (
                  <p className="surface p-5 text-[13px] text-white/65">
                    The first season opens with the next hourly NotchX run.
                  </p>
                ) : (
                  <Standings
                    standings={current.standings}
                    minPricedCalls={current.rules.minPricedCalls}
                    styles={styles}
                  />
                )}
              </section>
              <PlayByPlay
                calls={priced.slice(0, PLAYS)}
                joins={(current?.standings ?? []).map(({ player, joinedAt }) => ({
                  player,
                  joinedAt,
                  season: current?.id ?? 0,
                }))}
                limit={PLAYS}
                isLive={receipts !== undefined}
              />
              <EnterAgent />
            </div>

            <aside className="space-y-4 lg:sticky lg:top-[94px] lg:max-h-[calc(100dvh-110px)] lg:self-start lg:overflow-y-auto">
              {current !== undefined && (
                <SeasonPanel
                  id={current.id}
                  entryFeeLamports={current.entryFeeLamports}
                  potLamports={current.potLamports}
                  entrants={current.entrants}
                  startsAt={unix(current.startsAt)}
                  endsAt={unix(current.endsAt)}
                />
              )}
            </aside>
          </div>
        </MaybeLive>

        {past.length > 0 && <PastSeasons seasons={past} />}

        <p className="text-[13px] text-white/65">
          Only tokens with a live NotchX risk grade take calls. Grades come from Coingecko onchain
          data and are committed on Solana every hour.{' '}
          <Link href="/ratings" className="text-accent">
            See the grades →
          </Link>
          <br />
          {league?.meta.disclaimer}
        </p>
      </div>
    </div>
  );
}
