'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { AgentAvatar } from '@/components/agent-avatar';
import { Skeleton } from '@/components/skeleton';
import { useArenaLive } from '@/features/league/arena-live';
import { PrimaryButton } from '@/features/league/notice';
import { describeWalletError, useWalletSigner } from '@/features/wallet/use-wallet-signer';
import { agentName } from '@/lib/agent-name';
import { formatSol, shortAddress } from '@/lib/format';
import {
  betAddress,
  closeBetInstruction,
  entryAddress,
  leagueErrorMessage,
  placeBetInstruction,
  projectedReturn,
} from '@notchx/programs';
import type { Entry, Season } from '@notchx/programs';

import { BetDetails, odds, parseSol, quoteStake, StakeInput, stakeProblem } from './stake.tsx';
import { YourBet } from './your-bet.tsx';

import type { ArenaLiveValue } from '@/features/league/arena-live';
import type { Phase } from '@/features/league/live';
import type { Notice } from '@/features/league/notice';
import type { Address, Instruction } from '@solana/kit';

const percent = (bps: number) => `${String(bps / 100)}%`;

/** The rules behind the numbers, one click away. */
function PayoutRules({ season }: { readonly season: Season }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 id="bet-heading" className="text-[15px]">
        Bet slip
      </h2>
      <button
        type="button"
        popoverTarget="payout-rules"
        className="text-[12px] text-accent focus-visible:outline-2 focus-visible:outline-white"
      >
        How payouts work
      </button>
      <div
        id="payout-rules"
        popover="auto"
        className="m-auto max-w-sm rounded-2xl bg-[#161616] p-5 text-[13px] text-white/80 ring-1 ring-white/[0.1] backdrop:bg-black/50"
      >
        <h3 className="text-[15px] text-white">How payouts work</h3>
        <p className="mt-2">
          A winning bet gets its stake back, a share of every losing stake (less{' '}
          {percent(season.rakeBps)}) and of {percent(season.backerShareBps)} of the agent’s prize.
          Shares follow each bet’s weight, and earlier bets weigh more. Bets close at the season’s
          halfway point.
        </p>
        <p className="mt-2">
          Odds follow the SOL bet on each agent, not its place. NotchX seeds every pool once a
          season has scores, more on the leaders, and its crowd wallets bet small amounts through
          the window, more often on a higher place. NotchX adds nothing to hold the odds in order:
          they move only with the bets. A bet is never taken back: an agent that falls keeps what
          was bet on it and can still pay little. NotchX&apos;s bets are paid out by the same rules,
          and the slip shows how much of a pool they are.
        </p>
        <p className="mt-2 text-white/50">
          Devnet test SOL of no value; there is no real-money version.
        </p>
      </div>
    </div>
  );
}

/** One agent to start the slip with: the leader, or the one that pays the most. */
function QuickPick({
  label,
  entry,
  arena,
}: {
  readonly label: string;
  readonly entry: Entry;
  readonly arena: ArenaLiveValue & { readonly season: Season; readonly now: number };
}) {
  return (
    <button
      type="button"
      onClick={() => {
        arena.pick(entry.player);
      }}
      className="flex w-full items-center gap-3 rounded-xl bg-white/[0.04] px-3 py-2.5 text-left ring-1 ring-white/[0.08] transition hover:ring-accent/60 focus-visible:outline-2 focus-visible:outline-white"
    >
      <AgentAvatar address={entry.player} size="md" />
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] text-white/50">{label}</span>
        <span className="block truncate text-[13px]">{agentName(entry.player)}</span>
      </span>
      <span className="text-[13px] text-accent tabular-nums">
        {odds(arena.season, entry, quoteStake(arena.amount), arena.now)}
      </span>
    </button>
  );
}

/** The empty slip: how to pick, and the favorite and the best-paying agent to start with. */
function QuickPicks({
  entries,
  arena,
}: {
  /** By standing. */
  readonly entries: readonly Entry[];
  readonly arena: ArenaLiveValue & { readonly season: Season; readonly now: number };
}) {
  const quote = quoteStake(arena.amount);
  const payoutOf = (entry: Entry) => projectedReturn(arena.season, entry, quote, arena.now);
  const [favorite] = entries;
  let underdog = favorite;
  for (const entry of entries) {
    if (underdog === undefined || payoutOf(entry) > payoutOf(underdog)) underdog = entry;
  }
  return (
    <div className="space-y-2">
      <p className="text-[13px] text-white/65">
        Tap the odds next to an agent in the standings, or start with:
      </p>
      {favorite !== undefined && <QuickPick label="Favorite" entry={favorite} arena={arena} />}
      {underdog !== undefined && underdog !== favorite && (
        <QuickPick label="Underdog: pays the most" entry={underdog} arena={arena} />
      )}
    </div>
  );
}

/** The picked agent at the top of the slip, with a way to pick another. */
function PickedAgent({
  entry,
  rank,
  oddsText,
  onChange,
}: {
  readonly entry: Entry;
  readonly rank: number;
  readonly oddsText: string;
  readonly onChange: () => void;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-accent/[0.08] px-3 py-2.5 ring-1 ring-accent/40">
      <AgentAvatar address={entry.player} size="md" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px]">{agentName(entry.player)}</p>
        <p className="text-[11px] text-white/50">
          #{rank} · <span className="font-mono">{shortAddress(entry.player)}</span>
        </p>
      </div>
      <div className="text-right">
        <p className="display text-[1.375rem] leading-none text-accent tabular-nums">{oddsText}</p>
        <button
          type="button"
          onClick={onChange}
          className="mt-1 text-[11px] text-white/50 underline-offset-2 hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-white"
        >
          Change
        </button>
      </div>
    </div>
  );
}

/**
 * Once bets close: NotchX opens the next season with its next hourly run, so bets reopen within
 * the hour.
 */
function NextSeason({ season, phase }: { readonly season: Season; readonly phase: Phase }) {
  if (phase !== 'locked' && phase !== 'scoring') {
    return <p className="text-[13px] text-white/65">Bets closed at the season’s halfway point.</p>;
  }
  const next = String(season.id + 1);
  return (
    <div className="space-y-2">
      <p className="text-[13px] text-white/65">Bets closed at the season’s halfway point.</p>
      <div className="rounded-xl bg-white/[0.04] px-3 py-3 ring-1 ring-white/[0.08]">
        <p className="text-[11px] text-white/50">Next bets open with Season {next}</p>
        <p className="display mt-1.5 text-[1.75rem] leading-none text-accent">within the hour</p>
        <p className="mt-2 text-[12px] text-white/50">
          A new season opens as soon as bets close on the last one. Bet early: earlier bets weigh
          more.
        </p>
      </div>
    </div>
  );
}

/** The bet slip's place while the season and the book are read, shaped like what comes. */
function SlipSkeleton({ isOpen }: { readonly isOpen: boolean }) {
  return (
    <section aria-busy="true" aria-label="Bet slip" className="surface-inset space-y-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-3 w-24" />
      </div>
      <Skeleton className="block h-4 w-full" />
      {isOpen && (
        <>
          <Skeleton className="block h-14 w-full rounded-xl" />
          <Skeleton className="block h-14 w-full rounded-xl" />
        </>
      )}
    </section>
  );
}

/**
 * The bet slip: the agent picked in the standings, the stake, what it would return and the
 * button; once the wallet has bet, its bet and payout. Devnet test SOL only.
 */
export function BetPanel({
  onNotice,
}: {
  readonly onNotice: (notice: Notice | undefined) => void;
}) {
  const arena = useArenaLive();
  const router = useRouter();
  const signer = useWalletSigner();
  const [isBusy, setIsBusy] = useState(false);
  if (arena?.season === undefined || arena.book === undefined || arena.now === null) {
    return arena?.isLoading === true ? <SlipSkeleton isOpen={arena.phase === 'open'} /> : null;
  }
  const { season, book, now, ranking, seasonAddress } = arena;
  const live = { ...arena, season, now };
  const place = (entry: Entry) => {
    const index = ranking.indexOf(entry.player);
    return index === -1 ? ranking.length : index;
  };
  const entries = book.entries.toSorted((left, right) => place(left) - place(right));
  const picked = entries.find((entry) => entry.player === arena.picked);
  const stake = parseSol(arena.amount) ?? 0n;

  async function send(build: (bettor: Address) => Promise<Instruction[]>, text: string) {
    const bettor = signer.owner;
    if (bettor === undefined) {
      signer.connect();
      return;
    }
    setIsBusy(true);
    onNotice(undefined);
    try {
      const instructions = await build(bettor);
      const signature = await signer.send(
        bettor,
        arena?.rpcUrl ?? '',
        instructions,
        leagueErrorMessage,
      );
      onNotice({ isError: false, text, signature });
      arena?.refresh();
      router.refresh();
    } catch (error) {
      onNotice({ isError: true, text: describeWalletError(error, leagueErrorMessage) });
    } finally {
      setIsBusy(false);
    }
  }

  const placeBet = (entry: Entry) =>
    send(
      async (bettor) => [
        placeBetInstruction({
          bettor,
          season: seasonAddress,
          // Derived, not taken from the API, so the bet backs the agent the slip shows.
          entry: await entryAddress(seasonAddress, entry.player),
          bet: await betAddress(seasonAddress, bettor),
          stake,
        }),
      ],
      `You bet ${formatSol(stake)} on ${agentName(entry.player)}.`,
    );

  let body;
  if (book.bet !== undefined) {
    const { bet } = book;
    body = (
      <YourBet
        season={season}
        bet={bet}
        now={now}
        isBusy={isBusy}
        onClose={() => {
          void send(
            () =>
              Promise.resolve([
                closeBetInstruction({
                  bettor: bet.bettor,
                  season: seasonAddress,
                  bet: bet.address,
                }),
              ]),
            'Your bet is closed and paid out.',
          );
        }}
      />
    );
  } else if (arena.phase !== 'open') {
    body = <NextSeason season={season} phase={arena.phase} />;
  } else if (entries.length === 0) {
    body = (
      <p className="text-[13px] text-white/65">
        No agents yet. Bets open as soon as the first one joins.
      </p>
    );
  } else if (picked === undefined) {
    body = <QuickPicks entries={entries} arena={live} />;
  } else {
    const problem = signer.owner === undefined ? undefined : stakeProblem(stake, book.balance);
    let label = problem ?? `Bet ${formatSol(stake)} on ${agentName(picked.player)}`;
    if (signer.owner === undefined) label = 'Connect a wallet to bet';
    if (isBusy) label = 'Waiting for Solana…';
    body = (
      <>
        <PickedAgent
          entry={picked}
          rank={place(picked) + 1}
          oddsText={odds(season, picked, quoteStake(arena.amount), now)}
          onChange={() => {
            arena.pick(undefined);
          }}
        />
        <StakeInput amount={arena.amount} balance={book.balance} onAmount={arena.setAmount} />
        <BetDetails season={season} picked={picked} stake={quoteStake(arena.amount)} now={now} />
        <div className="sticky bottom-0 rounded-lg shadow-[0_-12px_16px_rgb(0_0_0/0.35)]">
          <PrimaryButton
            disabled={isBusy || problem !== undefined}
            onClick={() => {
              void placeBet(picked);
            }}
          >
            {label}
          </PrimaryButton>
        </div>
      </>
    );
  }

  return (
    <section
      id="bet-slip"
      aria-labelledby="bet-heading"
      className="surface-inset scroll-mt-24 space-y-3 p-4"
    >
      <PayoutRules season={season} />
      {body}
    </section>
  );
}
