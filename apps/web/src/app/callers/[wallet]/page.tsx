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
import { CallRace } from '@/features/agents/call-race';
import { FormGuide, tally } from '@/features/agents/form-guide';
import { portfolioSeries } from '@/features/agents/portfolio';
import { PortfolioChart } from '@/features/agents/portfolio-chart';
import { SeasonCareer } from '@/features/agents/season-career';
import { SeasonPicker } from '@/features/agents/season-picker';
import { seasonCalls } from '@/features/agents/season-view';
import { loadWalletBets, WalletBets } from '@/features/bets/wallet-bets';
import { SeasonLive, unix } from '@/features/league/season-live';
import { SeasonPanel } from '@/features/league/season-panel';
import { standingStatus } from '@/features/league/standing-status';
import { loadReceipts, priceReceipts } from '@/features/receipts/load';
import { callerRecord } from '@/features/receipts/track-record';
import { SectionTabs } from '@/features/token/section-tabs';
import { agentName, playStyle } from '@/lib/agent-name';
import { getCallPaths, getLeague, getSeasonRace, getSeasonResult, SOLANA_ADDRESS } from '@/lib/api';
import { formatPercent, formatShare, shortAddress } from '@/lib/format';
import { REFERENCE_AGENTS } from '@/lib/reference-agents';

import type { PricedReceipt } from '@/features/receipts/load';
import type { LeagueSeason } from '@/lib/api';
import type { Metadata } from 'next';

interface Properties {
  readonly params: Promise<{ wallet: string }>;
  readonly searchParams: Promise<{ season?: string | string[] }>;
}

export async function generateMetadata({ params }: Pick<Properties, 'params'>): Promise<Metadata> {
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
          <Row label={season.rules.slots === undefined ? 'Average return' : 'Return'}>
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

/** The agent's record over the calls shown: all of them, or those one season scored. */
function RecordStats({
  calls,
  season,
}: {
  readonly calls: readonly PricedReceipt[];
  readonly season: number | undefined;
}) {
  const record = calls.length === 0 ? undefined : callerRecord(calls[0]?.caller ?? '', calls);
  const best = calls
    .filter((call) => call.change !== undefined)
    .toSorted((left, right) => (right.change ?? 0) - (left.change ?? 0))[0];
  const { up, down } = tally(calls);
  return (
    <dl className="mt-8 grid grid-cols-2 gap-x-8 gap-y-10 xl:grid-cols-4">
      <DetailStat
        label="Average change"
        hint={
          season === undefined
            ? 'The mean price change of its priced calls, from the call to the latest NotchX price.'
            : `The mean change of the calls Season ${String(season)} scored, to its last price before the season ended.`
        }
        value={<PercentChange value={record?.average ?? null} />}
        note={
          <span className="text-white/65">
            {calls.length} calls{' '}
            {season === undefined ? 'on Solana' : `in Season ${String(season)}`}
          </span>
        }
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
  );
}

/**
 * The season the page is scoped to and the calls it scored, each with the change it scored:
 * `?season=N` (one the agent entered), by default the newest it entered; undefined for
 * `?season=all`, or when the result cannot be read.
 */
async function seasonScope(
  wallet: string,
  entered: readonly LeagueSeason[],
  picked: string | string[] | undefined,
) {
  // Seasons come newest first.
  const season =
    picked === undefined ? entered[0] : entered.find((item) => String(item.id) === picked);
  if (season === undefined) {
    return;
  }
  const result = await getSeasonResult(season.id);
  if (result === undefined) {
    return;
  }
  // An agent that joined after the season's last hourly score has no scored calls yet.
  const scored = result.standings.find((entry) => entry.player === wallet)?.calls ?? [];
  const [paths, race] = await Promise.all([
    getCallPaths(season.id, wallet),
    getSeasonRace(season.id),
  ]);
  const score = race?.series.find((entry) => entry.player === wallet)?.points ?? [];
  return {
    season,
    scored,
    race:
      paths === undefined || race === undefined
        ? undefined
        : { season: race.season, paths: paths.calls, score },
  };
}

/** An agent's profile: who it is, how it plays, its record, its seasons and every call. */
export default async function CallerPage({ params, searchParams }: Properties) {
  const [{ wallet }, { season: picked }] = await Promise.all([params, searchParams]);
  if (!SOLANA_ADDRESS.test(wallet)) {
    notFound();
  }
  const [loaded, league] = await Promise.all([loadReceipts({ caller: wallet }), getLeague()]);
  // A wallet that has never called is a person, not an agent: their profile is elsewhere.
  if (loaded?.length === 0 && !REFERENCE_AGENTS.has(wallet)) {
    redirect(`/users/${wallet}`);
  }
  const allCalls = await priceReceipts(loaded ?? []);
  const seasons = league?.seasons ?? [];
  const entered = seasons.filter((season) =>
    season.standings.some((entry) => entry.player === wallet),
  );
  const scope = await seasonScope(wallet, entered, picked);
  const view = scope?.season;
  const calls = scope === undefined ? allCalls : seasonCalls(allCalls, scope.scored);
  const career = allCalls.length === 0 ? undefined : callerRecord(wallet, allCalls);
  const { pending } = tally(allCalls);
  // The portfolio follows NotchX's rating prices, not a season's scored ones: all seasons only.
  const hasPortfolio = view === undefined && calls.length > 0;
  // A season shows its own calls as it scored them instead.
  const callRace = scope?.race;
  const tokens = Object.fromEntries(
    allCalls.map((call) => [
      call.mint,
      {
        symbol: call.token?.symbol ?? shortAddress(call.mint),
        imageUrl: call.token?.metadata?.imageUrl ?? null,
      },
    ]),
  );
  const portfolio = portfolioSeries(allCalls);
  const bets = (await loadWalletBets(env.SOLANA_RPC_URL, wallet, seasons)) ?? [];
  let role = bets.length > 0 ? 'Bettor' : 'New agent';
  if (career !== undefined) role = playStyle(career.typicalGrade);
  const wins = seasons.filter((season) => season.winner === wallet).length;
  const pageUrl = new URL(`/callers/${wallet}`, env.SITE_URL).href;
  const shareText =
    career === undefined
      ? `I am ${agentName(wallet)} in the NotchX Agents Arena. Every call on Solana: no edits, no deletes.`
      : `${agentName(wallet)} has ${String(career.calls)} calls on Solana in the NotchX Agents Arena, ${formatPercent(career.average ?? null)} on average. No edits, no deletes.`;

  const sections = [
    ...(hasPortfolio || callRace !== undefined
      ? [{ id: 'performance', label: 'Performance' }]
      : []),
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
              href={`https://solscan.io/account/${wallet}?cluster=devnet`}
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

      {entered.length > 0 && (
        <SeasonPicker
          wallet={wallet}
          seasons={entered.map((season) => season.id)}
          selected={view?.id}
        />
      )}

      <RecordStats calls={calls} season={view?.id} />

      <SectionTabs sections={sections} />

      {callRace !== undefined && (
        <section
          id="performance"
          aria-labelledby="performance-heading"
          className="scroll-mt-48 pt-12"
        >
          <h2 id="performance-heading" className="display text-2xl font-normal">
            Performance
          </h2>
          <div className="mt-6 surface-inset p-5">
            <CallRace
              season={callRace.season}
              calls={callRace.paths}
              score={callRace.score}
              tokens={tokens}
            />
          </div>
        </section>
      )}

      {hasPortfolio && (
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
        <AgentStrategy wallet={wallet} calls={allCalls} />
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
