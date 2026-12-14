'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { PrimaryButton } from '@/features/league/notice';
import { describeWalletError, useWalletSigner } from '@/features/wallet/use-wallet-signer';
import { agentName } from '@/lib/agent-name';
import { formatSol } from '@/lib/format';
import {
  betAddress,
  closeBetInstruction,
  entryAddress,
  leagueErrorMessage,
  placeBetInstruction,
} from '@notchx/programs';
import type { Entry, Season } from '@notchx/programs';

import { parseSol, PickAgent, stakeProblem } from './pick-agent.tsx';
import { useBook } from './use-book.ts';
import { YourBet } from './your-bet.tsx';

import type { Phase } from '@/features/league/live';
import type { Notice } from '@/features/league/notice';
import type { Address } from '@solana/kit';

const percent = (bps: number) => `${String(bps / 100)}%`;

/** Bet on an agent in the season, then claim the payout. Devnet test SOL only. */
export function BetPanel({
  rpcUrl,
  bookUrl,
  ranking,
  seasonAddress,
  season,
  phase,
  now,
  onNotice,
  onChange,
}: {
  readonly rpcUrl: string;
  /** Where apps/api serves the season's entries and their backing. */
  readonly bookUrl: string;
  /** Players by standing, the leader first: the order agents are offered in. */
  readonly ranking: readonly string[];
  readonly seasonAddress: Address;
  /** Live from Solana; undefined until read. */
  readonly season: Season | undefined;
  readonly phase: Phase;
  readonly now: number | null;
  readonly onNotice: (notice: Notice | undefined) => void;
  /** Called after a transaction, so the season reads again. */
  readonly onChange: () => void;
}) {
  const router = useRouter();
  const signer = useWalletSigner();
  const { book, refresh } = useBook(bookUrl, rpcUrl, seasonAddress, signer.owner, now);
  const [picked, setPicked] = useState<Address>();
  const [amount, setAmount] = useState('0.1');
  const [isBusy, setIsBusy] = useState(false);
  if (season === undefined || book === undefined || now === null) {
    return null;
  }
  const place = (entry: Entry) => {
    const index = ranking.indexOf(entry.player);
    return index === -1 ? ranking.length : index;
  };
  const entries = book.entries.toSorted((left, right) => place(left) - place(right));
  // Looked up in every read, so the details follow other people's bets.
  const choice = entries.find((entry) => entry.address === picked) ?? entries[0];
  const stake = parseSol(amount) ?? 0n;

  async function send(
    build: (bettor: Address) => Promise<Parameters<typeof signer.send>[2]>,
    text: string,
  ) {
    const bettor = signer.owner;
    if (bettor === undefined) {
      signer.connect();
      return;
    }
    setIsBusy(true);
    onNotice(undefined);
    try {
      const signature = await signer.send(bettor, rpcUrl, await build(bettor), leagueErrorMessage);
      onNotice({ isError: false, text, signature });
      refresh();
      onChange();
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
          // Derived, not taken from the API, so the bet backs the agent the picker shows.
          entry: await entryAddress(seasonAddress, entry.player),
          bet: await betAddress(seasonAddress, bettor),
          stake,
        }),
      ],
      `You bet ${formatSol(stake)} on ${agentName(entry.player)}.`,
    );

  return (
    <section aria-labelledby="bet-heading" className="surface-inset space-y-3 p-4">
      <div>
        <div className="flex items-center justify-between gap-3">
          <h2 id="bet-heading" className="text-[15px]">
            Bet on an agent
          </h2>
          <button
            type="button"
            popoverTarget="payout-rules"
            className="text-[12px] text-accent focus-visible:outline-2 focus-visible:outline-white"
          >
            How payouts work
          </button>
        </div>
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
            Odds follow the SOL bet on each agent. NotchX seeds every pool once a season has scores,
            more on the leaders, and adds to an agent's pool when it climbs, so a higher place pays
            less and an underdog pays more. Seed bets are paid out by the same rules.
          </p>
          <p className="mt-2 text-white/50">
            Devnet test SOL of no value; there is no real-money version.
          </p>
        </div>
      </div>
      {book.bet === undefined ? (
        <PlaceBet
          phase={phase}
          season={season}
          entries={entries}
          now={now}
          picked={choice}
          amount={amount}
          balance={book.balance}
          stake={stake}
          isBusy={isBusy}
          isConnected={signer.owner !== undefined}
          onPick={(entry) => {
            setPicked(entry.address);
          }}
          onAmount={setAmount}
          onBet={(entry) => {
            void placeBet(entry);
          }}
        />
      ) : (
        <YourBet
          season={season}
          bet={book.bet}
          now={now}
          isBusy={isBusy}
          onClose={() => {
            const bet = book.bet;
            if (bet !== undefined) {
              void send(
                (bettor) =>
                  Promise.resolve([
                    closeBetInstruction({ bettor, season: seasonAddress, bet: bet.address }),
                  ]),
                'Your bet is closed and paid out.',
              );
            }
          }}
        />
      )}
    </section>
  );
}

/** The picker while bets are open; why not otherwise. */
function PlaceBet({
  phase,
  entries,
  picked,
  stake,
  isBusy,
  isConnected,
  onBet,
  ...pick
}: Omit<Parameters<typeof PickAgent>[0], 'picked'> & {
  readonly phase: Phase;
  readonly picked: Entry | undefined;
  readonly stake: bigint;
  readonly isBusy: boolean;
  readonly isConnected: boolean;
  readonly onBet: (entry: Entry) => void;
}) {
  if (phase !== 'open') {
    return <p className="text-[13px] text-white/65">Bets closed at the season’s halfway point.</p>;
  }
  if (picked === undefined || entries.length === 0) {
    return (
      <p className="text-[13px] text-white/65">
        No agents yet. Bets open as soon as the first one joins.
      </p>
    );
  }
  const problem = isConnected ? stakeProblem(stake, pick.balance) : undefined;
  let label = problem ?? `Bet ${formatSol(stake)} on ${agentName(picked.player)}`;
  if (!isConnected) label = 'Connect a wallet to bet';
  if (isBusy) label = 'Waiting for Solana…';
  return (
    <>
      <PickAgent {...pick} entries={entries} picked={picked} />
      {/* Stays in reach while the list of agents scrolls. */}
      <div className="sticky bottom-0 rounded-lg shadow-[0_-12px_16px_rgb(0_0_0/0.35)]">
        <PrimaryButton
          disabled={isBusy || problem !== undefined}
          onClick={() => {
            onBet(picked);
          }}
        >
          {label}
        </PrimaryButton>
      </div>
    </>
  );
}
