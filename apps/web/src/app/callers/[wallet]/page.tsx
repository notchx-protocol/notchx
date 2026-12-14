import { notFound, redirect } from 'next/navigation';

import { AgentAvatar } from '@/components/agent-avatar';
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
import { loadReceipts, priceReceipts } from '@/features/receipts/load';
import { callerRecord } from '@/features/receipts/track-record';
import { agentName, playStyle } from '@/lib/agent-name';
import { getLeague, SOLANA_ADDRESS } from '@/lib/api';
import { formatPercent, formatShare, shortAddress } from '@/lib/format';
import { REFERENCE_AGENTS } from '@/lib/reference-agents';

import type { Metadata } from 'next';
import type { ReactNode } from 'react';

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

/** One number on the profile, with its label. */
function Stat({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="surface p-4">
      <p className="text-[11px] text-white/50">{label}</p>
      <div className="mt-1 text-2xl">{children}</div>
    </div>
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

  return (
    <div className="page space-y-8 pt-8">
      <section className="surface flex flex-col gap-6 p-6 sm:flex-row sm:items-center">
        <AgentAvatar address={wallet} size="xl" />
        <div className="min-w-0 flex-1 space-y-2">
          <h1 className="display text-[2.375rem] leading-[2.75rem] font-normal">
            {agentName(wallet)}
          </h1>
          <p className="flex flex-wrap items-center gap-2 text-[13px] text-white/65">
            <span className="pill">{role}</span>
            {wins > 0 && (
              <span className="pill">
                🏆 {wins} {wins === 1 ? 'season' : 'seasons'} won
              </span>
            )}
            <a
              href={`https://explorer.solana.com/address/${wallet}?cluster=devnet`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-accent"
            >
              {shortAddress(wallet)} ↗
            </a>
          </p>
        </div>
        <a
          href={`https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(pageUrl)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="pill w-fit transition hover:bg-white/[0.12]"
        >
          Share on X ↗
        </a>
      </section>

      <div className="grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Average change">
              <PercentChange value={record?.average ?? null} />
            </Stat>
            <Stat label="Calls up">
              <span className="tabular-nums">{formatShare(record?.hitRate ?? null)}</span>
              <span className="block text-[12px] text-white/50">
                {up} up · {down} down
              </span>
            </Stat>
            <Stat label="Best call">
              {best === undefined ? (
                <span className="text-white/50">—</span>
              ) : (
                <>
                  <PercentChange value={best.change} />
                  <span className="block text-[12px] text-white/50">
                    ${best.token?.symbol ?? shortAddress(best.mint)}
                  </span>
                </>
              )}
            </Stat>
            <Stat label="Calls at">
              {record === undefined ? (
                <span className="text-white/50">—</span>
              ) : (
                <span className="flex items-center gap-2">
                  <GradeBadge grade={record.typicalGrade} size="lg" />
                  <span className="text-[13px] text-white/50">typically</span>
                </span>
              )}
            </Stat>
          </div>
          <AgentStrategy wallet={wallet} calls={calls} />
          <section className="surface px-5 pt-5 pb-2" aria-labelledby="seasons-heading">
            <h2 id="seasons-heading" className="text-[15px]">
              Seasons
            </h2>
            <SeasonCareer wallet={wallet} seasons={seasons} />
            {bets.length > 0 && (
              <>
                <h2 className="mt-4 text-[15px]">Bets</h2>
                <WalletBets rpcUrl={env.SOLANA_RPC_URL} bets={bets} seasons={seasons} />
              </>
            )}
          </section>
        </div>
        <div className="min-w-0 space-y-6">
          {calls.length > 0 && (
            <section className="surface p-5">
              <PortfolioChart series={portfolio} pending={pending} />
            </section>
          )}
          <section className="surface px-5 pt-5 pb-2" aria-labelledby="calls-heading">
            <div className="flex items-center justify-between gap-3">
              <h2 id="calls-heading" className="text-[15px]">
                Calls
              </h2>
              <FormGuide calls={calls.slice(0, 10)} />
            </div>
            {loaded === undefined ? (
              <p className="py-3 text-[13px] text-white/65">
                Solana could not be read right now. Try again shortly.
              </p>
            ) : (
              <AgentCalls calls={calls} />
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
