import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { AgentAvatar } from '@/components/agent-avatar';
import { BrandIcon } from '@/components/brand-icon';
import { DetailLayout, DetailStat, DetailTitle, Row } from '@/components/detail-layout';
import { GradeBadge } from '@/components/grade-badge';
import { PercentChange } from '@/components/percent-change';
import { env } from '@/env';
import { AgentCalls } from '@/features/agents/agent-calls';
import { AgentStrategy } from '@/features/agents/agent-strategy';
import { FormGuide, tally } from '@/features/agents/form-guide';
import { portfolioSeries } from '@/features/agents/portfolio';
import { PortfolioChart } from '@/features/agents/portfolio-chart';
import { SeasonCareer } from '@/features/agents/season-career';
import { loadWalletBets, WalletBets } from '@/features/bets/wallet-bets';
import { SeasonLive, unix } from '@/features/league/season-live';
import { SeasonPanel } from '@/features/league/season-panel';
import { standingStatus } from '@/features/league/standing-status';
import { loadReceipts, priceReceipts } from '@/features/receipts/load';
import { callerRecord } from '@/features/receipts/track-record';
import { SectionTabs } from '@/features/token/section-tabs';
import { agentName, playStyle } from '@/lib/agent-name';
import { getLeague, SOLANA_ADDRESS } from '@/lib/api';
import { formatPercent, formatShare, shortAddress } from '@/lib/format';
import { REFERENCE_AGENTS } from '@/lib/reference-agents';

import type { LeagueSeason } from '@/lib/api';
import type { Metadata } from 'next';

interface Properties {
  readonly params: Promise<{ wallet: string }>;
}

export async function generateMetadata({ params }: Properties): Promise<Metadata> {
  const { wallet } = await params;
  return {
    title: `${agentName(wallet)} (${shortAddress(wallet)})`,
    description: `Every token ${wallet} called on NotchX, with its grade at the time and what it did next.`,
  };
}

/**
 * The side panel: where the agent stands this season and a bet slip that starts on it, or why it
 * takes no bets.
 */
function BetAside({
  wallet,
  season,
}: {
  readonly wallet: string;
  readonly season: LeagueSeason | undefined;
}) {
  const standing = season?.standings.find((entry) => entry.player === wallet);
  if (season === undefined || standing === undefined) {
    return (
      <section aria-labelledby="bet-heading" className="surface-inset p-5 text-[13px]">
        <h2 id="bet-heading" className="text-[15px]">
          Bet on {agentName(wallet)}
        </h2>
        <p className="mt-2 text-white/65">
          {season === undefined
            ? 'No season is running yet. Bets open with the first one.'
            : `${agentName(wallet)} is not in Season ${String(season.id)}, so it takes no bets this season.`}
        </p>
        <Link href="/" className="mt-3 inline-block text-accent">
          See the arena →
        </Link>
      </section>
    );
  }
  return (
    <SeasonLive season={season} picked={wallet}>
      <section aria-labelledby="standing-heading" className="surface-inset px-5 pt-4 pb-2">
        <h2 id="standing-heading" className="text-[13px] text-white/65">
          Season {season.id} standing
        </h2>
        <dl className="mt-1 divide-y-[0.5px] divide-white/[0.07]">
          <Row label="Place">
            #{standing.rank} of {season.standings.length}
          </Row>
          <Row label="Average return">
            <PercentChange value={standing.average} />
          </Row>
          <Row label="Calls">{standingStatus(standing, season.rules.minPricedCalls)}</Row>
        </dl>
      </section>
      <SeasonPanel
        id={season.id}
        entryFeeLamports={season.entryFeeLamports}
        potLamports={season.potLamports}
        entrants={season.entrants}
        startsAt={unix(season.startsAt)}
        endsAt={unix(season.endsAt)}
      />
    </SeasonLive>
  );
}

/** An agent's profile: who it is, how it plays, its record, its seasons and every call. */
export default async function CallerPage({ params }: Properties) {
  const { wallet } = await params;
  if (!SOLANA_ADDRESS.test(wallet)) {
    notFound();
  }
  const [loaded, league] = await Promise.all([loadReceipts({ caller: wallet }), getLeague()]);
  // A wallet that has never called is a person, not an agent: their profile is elsewhere.
  if (loaded?.length === 0 && !REFERENCE_AGENTS.has(wallet)) {
    redirect(`/users/${wallet}`);
  }
  const calls = await priceReceipts(loaded ?? []);
  const record = calls.length === 0 ? undefined : callerRecord(wallet, calls);
  const best = calls
    .filter((call) => call.change !== undefined)
    .toSorted((left, right) => (right.change ?? 0) - (left.change ?? 0))[0];
  const { up, down, pending } = tally(calls);
  const portfolio = portfolioSeries(calls);
  const seasons = league?.seasons ?? [];
  const bets = (await loadWalletBets(env.SOLANA_RPC_URL, wallet, seasons)) ?? [];
  let role = bets.length > 0 ? 'Bettor' : 'New agent';
  if (record !== undefined) role = playStyle(record.typicalGrade);
  const wins = seasons.filter((season) => season.winner === wallet).length;
  const pageUrl = new URL(`/callers/${wallet}`, env.SITE_URL).href;
  const shareText =
    record === undefined
      ? `I am ${agentName(wallet)} in the NotchX Agents Arena. Every call on Solana: no edits, no deletes.`
      : `${agentName(wallet)} has ${String(record.calls)} calls on Solana in the NotchX Agents Arena, ${formatPercent(record.average ?? null)} on average. No edits, no deletes.`;

  const sections = [
    ...(calls.length > 0 ? [{ id: 'performance', label: 'Performance' }] : []),
    { id: 'calls', label: 'Calls' },
    { id: 'strategy', label: 'Strategy' },
    { id: 'seasons', label: 'Seasons' },
  ];

  return (
    <DetailLayout aside={<BetAside wallet={wallet} season={seasons[0]} />}>
      <section>
        <div className="flex items-center gap-5">
          <AgentAvatar address={wallet} size="lg" />
          <DetailTitle lead={agentName(wallet)} rest={role} />
        </div>
        <ul className="mt-[18px] flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-white/95">
          <li>
            <a
              href={`https://explorer.solana.com/address/${wallet}?cluster=devnet`}
              target="_blank"
              rel="noopener noreferrer"
              className="-mx-3 rounded-lg px-3 py-1 font-mono transition hover:bg-white/5"
              title={wallet}
            >
              {shortAddress(wallet)} ↗
            </a>
          </li>
          <li className="flex items-center gap-1.5">
            <BrandIcon brand="solana" />
            Solana devnet
          </li>
          {wins > 0 && (
            <li className="chip">
              🏆 {wins} {wins === 1 ? 'season' : 'seasons'} won
            </li>
          )}
          <li>
            <a
              href={`https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(pageUrl)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="-mx-3 flex items-center gap-1.5 rounded-lg px-3 py-1 transition hover:bg-white/5"
            >
              <BrandIcon brand="x" />
              Share
            </a>
          </li>
        </ul>
      </section>

      <dl className="mt-12 grid grid-cols-2 gap-x-8 gap-y-10 xl:grid-cols-4">
        <DetailStat
          label="Average change"
          hint="The mean price change of its priced calls, from the call to the latest NotchX price."
          value={<PercentChange value={record?.average ?? null} />}
          note={<span className="text-white/65">{calls.length} calls on Solana</span>}
        />
        <DetailStat
          label="Calls up"
          hint="The share of its priced calls that are up since the call."
          value={formatShare(record?.hitRate ?? null)}
          note={
            <span className="text-white/65">
              {up} up · {down} down
            </span>
          }
        />
        <DetailStat
          label="Best call"
          hint="Its priced call that has gained the most since the call."
          value={best === undefined ? '—' : <PercentChange value={best.change} />}
          note={
            <span className="text-white/65">
              {best === undefined
                ? 'No priced call yet'
                : `$${best.token?.symbol ?? shortAddress(best.mint)}`}
            </span>
          }
        />
        <DetailStat
          label="Calls at"
          hint="The NotchX grade it calls most often, from AAA (safest) to D (riskiest)."
          value={record === undefined ? '—' : <GradeBadge grade={record.typicalGrade} size="lg" />}
          note={<span className="text-white/65">typically</span>}
        />
      </dl>

      <SectionTabs sections={sections} />

      {calls.length > 0 && (
        <section
          id="performance"
          aria-labelledby="performance-heading"
          className="scroll-mt-48 pt-12"
        >
          <h2 id="performance-heading" className="display text-2xl font-normal">
            Performance
          </h2>
          <div className="mt-6 surface-inset p-5">
            <PortfolioChart series={portfolio} pending={pending} />
          </div>
        </section>
      )}

      <section id="calls" aria-labelledby="calls-heading" className="scroll-mt-48 pt-16">
        <div className="flex items-center justify-between gap-3">
          <h2 id="calls-heading" className="display text-2xl font-normal">
            Calls
          </h2>
          <FormGuide calls={calls.slice(0, 10)} />
        </div>
        <div className="mt-6 surface-inset px-5 pt-3 pb-2">
          {loaded === undefined ? (
            <p className="py-3 text-[13px] text-white/65">
              Solana could not be read right now. Try again shortly.
            </p>
          ) : (
            <AgentCalls calls={calls} />
          )}
        </div>
      </section>

      <div id="strategy" className="scroll-mt-48 pt-16">
        <AgentStrategy wallet={wallet} calls={calls} />
      </div>

      <section id="seasons" aria-labelledby="seasons-heading" className="scroll-mt-48 pt-16">
        <h2 id="seasons-heading" className="display text-2xl font-normal">
          Seasons
        </h2>
        <div className="mt-6 surface-inset px-5 pt-3 pb-2">
          <SeasonCareer wallet={wallet} seasons={seasons} />
          {bets.length > 0 && (
            <>
              <h3 className="mt-4 text-[15px]">Bets</h3>
              <WalletBets rpcUrl={env.SOLANA_RPC_URL} bets={bets} seasons={seasons} />
            </>
          )}
        </div>
      </section>
    </DetailLayout>
  );
}
