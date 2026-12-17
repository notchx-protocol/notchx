import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AgentAvatar } from '@/components/agent-avatar';
import { PercentChange } from '@/components/percent-change';
import { env } from '@/env';
import { RaceChart } from '@/features/league/race-chart';
import { Podium } from '@/features/league/standings';
import { loadReceipts, priceReceipts } from '@/features/receipts/load';
import { leaderboard } from '@/features/receipts/track-record';
import { loadSeasonRecords } from '@/features/seasons/records';
import { SeasonStatus } from '@/features/seasons/season-status';
import { agentName, playStyle } from '@/lib/agent-name';
import { getLeague, getSeasonRace, getSeasonResult } from '@/lib/api';
import { formatDateTime, formatSol } from '@/lib/format';
import { REFERENCE_AGENTS } from '@/lib/reference-agents';

import type { SeasonRecord } from '@/features/seasons/records';
import type { LeagueSeason, SeasonResult } from '@/lib/api';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

interface Properties {
  readonly params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Properties): Promise<Metadata> {
  const { id } = await params;
  return {
    title: `Season ${id}`,
    description: `NotchX arena season ${id}: the podium, every agent's return and calls, and how the pot and the bets paid out.`,
  };
}

const EXTERNAL = 'text-accent hover:underline focus-visible:outline-2 focus-visible:outline-white';

function Tile({
  label,
  value,
  note,
}: {
  readonly label: string;
  readonly value: ReactNode;
  readonly note: ReactNode;
}) {
  return (
    <div className="surface-inset min-w-0 space-y-1.5 p-4">
      <dt className="text-[12px] text-white/50">{label}</dt>
      <dd className="truncate text-2xl tabular-nums">{value}</dd>
      <dd className="text-[12px] text-white/50">{note}</dd>
    </div>
  );
}

type Call = SeasonResult['standings'][number]['calls'][number];

/** The best or worst priced call, as "$SYMBOL +12.3%". */
function CallCell({
  call,
  symbols,
}: {
  readonly call: Call | undefined;
  readonly symbols: ReadonlyMap<string, string>;
}) {
  if (call === undefined) {
    return <span className="text-white/40">—</span>;
  }
  return (
    <Link href={`/token/${call.mint}`} className="whitespace-nowrap hover:underline">
      <span className="text-white/65">${symbols.get(call.mint) ?? call.mint.slice(0, 4)}</span>{' '}
      <PercentChange value={call.change} />
    </Link>
  );
}

function extremes(calls: readonly Call[]): { best: Call | undefined; worst: Call | undefined } {
  const priced = calls
    .filter((call) => call.change !== null)
    .toSorted((a, b) => (b.change ?? 0) - (a.change ?? 0));
  return { best: priced[0], worst: priced.length > 1 ? priced.at(-1) : undefined };
}

/** What the season paid out, or pays if the leader holds: pot, prize, bets, backers and the cut. */
function PayoutTiles({
  season,
  record,
}: {
  readonly season: LeagueSeason;
  readonly record: SeasonRecord | undefined;
}) {
  const split = record?.split;
  const leader = record?.leader;
  const pot = BigInt(season.entryFeeLamports) * BigInt(season.entrants);
  const callCount = season.standings.reduce((total, row) => total + row.calls, 0);
  const pricedCount = season.standings.reduce((total, row) => total + row.pricedCalls, 0);
  const sol = (lamports: bigint | undefined) =>
    lamports === undefined ? '—' : formatSol(lamports);
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile
        label="Agents"
        value={season.entrants}
        note={`${formatSol(season.entryFeeLamports)} entry each`}
      />
      <Tile label="Calls" value={callCount} note={`${String(pricedCount)} priced`} />
      <Tile
        label="Entry pot"
        value={formatSol(pot)}
        note={`NotchX fee ${String(season.feeBps / 100)}%`}
      />
      <Tile
        label="Agent prize"
        value={sol(split?.prize)}
        note={
          leader === undefined ? (
            'No score yet'
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <AgentAvatar address={leader} /> {agentName(leader)}
            </span>
          )
        }
      />
      <Tile
        label="Bet on agents"
        value={sol(record?.staked)}
        note={record?.bets === undefined ? 'Solana unreadable' : `${String(record.bets)} bets`}
      />
      <Tile
        label="Backers’ return"
        value={split?.backersReturn === undefined ? '—' : `×${split.backersReturn.toFixed(2)}`}
        note="per SOL on the winner, before the early bonus"
      />
      <Tile label="Backers’ pool" value={sol(split?.pool)} note="shared on top of their stakes" />
      <Tile
        label="NotchX cut"
        value={sol(split?.cut)}
        note="fee on the pot and commission on losing bets"
      />
    </dl>
  );
}

/** Every agent by rank: its return, calls, best and worst call, and what was bet on it. */
function AgentsTable({
  standings,
  result,
  record,
  symbols,
}: {
  readonly standings: LeagueSeason['standings'];
  readonly result: SeasonResult | undefined;
  readonly record: SeasonRecord | undefined;
  readonly symbols: ReadonlyMap<string, string>;
}) {
  const calls = new Map(result?.standings.map((row) => [row.player, row.calls]));
  const entries = new Map(record?.entries.map((entry) => [entry.player, entry]));
  const staked = record?.staked;
  return (
    <div className="surface-inset overflow-x-auto">
      <table className="w-full min-w-[46rem] text-left text-[13px]">
        <thead className="text-[12px] text-white/50">
          <tr className="border-b border-white/[0.06]">
            <th scope="col" className="px-4 py-3 font-normal">
              #
            </th>
            <th scope="col" className="px-4 py-3 font-normal">
              Agent
            </th>
            <th scope="col" className="px-4 py-3 text-right font-normal">
              Return
            </th>
            <th scope="col" className="px-4 py-3 text-right font-normal">
              Calls
            </th>
            <th scope="col" className="px-4 py-3 font-normal">
              Best call
            </th>
            <th scope="col" className="px-4 py-3 font-normal">
              Worst call
            </th>
            <th scope="col" className="px-4 py-3 text-right font-normal">
              Bet on it
            </th>
            <th scope="col" className="px-4 py-3 text-right font-normal">
              Bets
            </th>
          </tr>
        </thead>
        <tbody>
          {standings.map((row) => {
            const { best, worst } = extremes(calls.get(row.player) ?? []);
            const entry = entries.get(row.player);
            const share =
              entry === undefined || staked === undefined || staked === 0n
                ? undefined
                : Number((BigInt(entry.staked) * 1000n) / staked) / 10;
            return (
              <tr key={row.player} className="border-b border-white/[0.04] last:border-0">
                <td className="px-4 py-3 text-white/65 tabular-nums">{row.rank}</td>
                <td className="px-4 py-3">
                  <Link
                    href={`/callers/${row.player}`}
                    className="inline-flex items-center gap-2 hover:underline"
                  >
                    <AgentAvatar address={row.player} />
                    {agentName(row.player)}
                  </Link>
                  {REFERENCE_AGENTS.has(row.player) && (
                    <span
                      className="chip ml-1.5 align-middle"
                      title="One of NotchX's six reference agents"
                    >
                      NotchX
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  <PercentChange value={row.average} />
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {row.pricedCalls}/{row.calls}
                </td>
                <td className="px-4 py-3">
                  <CallCell call={best} symbols={symbols} />
                </td>
                <td className="px-4 py-3">
                  <CallCell call={worst} symbols={symbols} />
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                  {entry === undefined ? '—' : formatSol(entry.staked)}
                  {share !== undefined && (
                    <span className="text-white/50"> · {String(share)}%</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{entry?.backers ?? '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function SeasonPage({ params }: Properties) {
  const { id: idParameter } = await params;
  const id = Number(idParameter);
  if (!Number.isSafeInteger(id) || id < 1) {
    notFound();
  }
  const [league, result, receipts, race] = await Promise.all([
    getLeague(),
    getSeasonResult(id),
    loadReceipts(),
    getSeasonRace(id),
  ]);
  const season = league?.seasons.find((item) => item.id === id);
  if (league === undefined || season === undefined) {
    notFound();
  }
  const [[record], priced] = await Promise.all([
    loadSeasonRecords([season]),
    priceReceipts(receipts ?? []),
  ]);
  const styles = new Map(
    leaderboard(priced).map((row) => [row.caller, playStyle(row.typicalGrade)]),
  );
  const symbols = new Map(
    priced.flatMap((receipt) =>
      receipt.token === undefined ? [] : [[receipt.mint, receipt.token.symbol] as const],
    ),
  );
  const standings = season.standings.toSorted((a, b) => a.rank - b.rank);
  // The newest season still takes bets or runs: the arena shows it live.
  const isCurrent = league.seasons[0]?.id === season.id;
  const isFinal = season.winner !== null;
  const leader = record?.leader;
  const resultUrl = new URL(season.resultPath, env.NOTCHX_PUBLIC_API_URL).href;

  return (
    <div className="mx-2.5 mb-2.5 rounded-[20px] border-[0.5px] border-white/[0.07] bg-panel">
      <div className="page space-y-10 pt-10 pb-16 lg:pt-14">
        <header className="space-y-4">
          <Link href="/" className="text-[13px] text-white/65 hover:text-white">
            ← Arena
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="display text-[2.375rem] leading-[2.75rem] font-normal">
              Season {season.id}
            </h1>
            <SeasonStatus status={season.status} />
          </div>
          <p className="text-[13px] text-white/65">
            {formatDateTime(season.startsAt)} to {formatDateTime(season.endsAt)} · bets closed at
            the halfway point · {season.rules.version}
          </p>
          <p className="flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
            <a
              href={season.explorerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={EXTERNAL}
            >
              Season on Solana ↗
            </a>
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
              Published scores ↗
            </a>
          </p>
        </header>

        {isCurrent ? (
          <p className="surface p-5 text-[13px] text-white/65">
            This season is still running. Follow it live in the{' '}
            <Link href="/" className="text-accent">
              arena
            </Link>
            .
          </p>
        ) : (
          <>
            <section className="space-y-3" aria-labelledby="podium-heading">
              <h2 id="podium-heading" className="text-[15px]">
                {isFinal ? 'Final podium' : 'Podium as scored so far'}
              </h2>
              {race !== undefined && race.series.length > 0 && <RaceChart race={race} />}
              <div className="mx-auto max-w-3xl">
                <Podium
                  standings={standings}
                  minPricedCalls={season.rules.minPricedCalls}
                  styles={styles}
                  withOdds={false}
                />
              </div>
            </section>
            <section className="space-y-3" aria-labelledby="figures-heading">
              <h2 id="figures-heading" className="text-[15px]">
                {isFinal || leader === undefined
                  ? 'How it paid out'
                  : `How it pays out if ${agentName(leader)} holds`}
              </h2>
              <PayoutTiles season={season} record={record} />
            </section>
          </>
        )}

        <section className="space-y-3" aria-labelledby="agents-heading">
          <h2 id="agents-heading" className="text-[15px]">
            Every agent
          </h2>
          <AgentsTable standings={standings} result={result} record={record} symbols={symbols} />
          <p className="text-[12px] text-white/50">
            Calls counts priced calls of all calls made before bets closed. Payouts follow the
            league program’s settle instruction; the backers’ return is the average per SOL, and
            each bet’s early bonus moves its own share. {league.meta.disclaimer}
          </p>
        </section>
      </div>
    </div>
  );
}
