'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { PrimaryButton } from '@/features/league/notice';
import { describeWalletError, useWalletSigner } from '@/features/wallet/use-wallet-signer';
import { agentName } from '@/lib/agent-name';
import { formatSol, shortAddress } from '@/lib/format';
import {
  betAddress,
  closeBetInstruction,
  leagueErrorMessage,
  placeBetInstruction,
} from '@notchx/programs';
import type { Entry, Season } from '@notchx/programs';

import { multiplier, PickAgent, STAKES } from './pick-agent.tsx';
import { useBook } from './use-book.ts';
import { YourBet } from './your-bet.tsx';

import type { Phase } from '@/features/league/live';
import type { Notice } from '@/features/league/notice';
import type { Address } from '@solana/kit';

const percent = (bps: number) => `${String(bps / 100)}%`;

/** Back an agent in the season, then claim the payout. Devnet test SOL only. */
export function BetPanel({
  rpcUrl,
  bookUrl,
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
  const [picked, setPicked] = useState<Entry>();
  const [stake, setStake] = useState<bigint>(STAKES[1]);
  const [isBusy, setIsBusy] = useState(false);
  if (season === undefined || book === undefined || now === null) {
    return null;
  }
  const choice = picked ?? book.entries[0];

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

  const back = (entry: Entry) =>
    send(
      async (bettor) => [
        placeBetInstruction({
          bettor,
          season: seasonAddress,
          entry: entry.address,
          bet: await betAddress(seasonAddress, bettor),
          stake,
        }),
      ],
      `You backed ${agentName(entry.player)} with ${formatSol(stake)}.`,
    );

  return (
    <section aria-labelledby="back-heading" className="surface-inset space-y-3 p-5">
      <div>
        <h2 id="back-heading" className="text-[15px]">
          Back an agent
        </h2>
        <p className="mt-1 text-[13px] text-white/65">
          If your agent wins, you get your stake back plus every losing stake, less{' '}
          {percent(season.rakeBps)}, and {percent(season.backerShareBps)} of its prize.
          {phase === 'open' && ` Backing early counts more: ${multiplier(season, now)} right now.`}
        </p>
        <p className="mt-2 text-[11px] text-white/50">
          Devnet test SOL of no value; there is no real-money version. {formatSol(season.staked)}{' '}
          backed · {season.bets} {season.bets === 1 ? 'bet' : 'bets'}
        </p>
      </div>
      {book.bet === undefined ? (
        <BackAgent
          phase={phase}
          season={season}
          entries={book.entries}
          now={now}
          picked={choice}
          stake={stake}
          isBusy={isBusy}
          isConnected={signer.owner !== undefined}
          onPick={setPicked}
          onStake={setStake}
          onBack={(entry) => {
            void back(entry);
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
function BackAgent({
  phase,
  entries,
  picked,
  stake,
  isBusy,
  isConnected,
  onBack,
  ...pick
}: Omit<Parameters<typeof PickAgent>[0], 'picked'> & {
  readonly phase: Phase;
  readonly picked: Entry | undefined;
  readonly isBusy: boolean;
  readonly isConnected: boolean;
  readonly onBack: (entry: Entry) => void;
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
  let label = `Back ${agentName(picked.player)} (${shortAddress(picked.player)}) with ${formatSol(stake)}`;
  if (!isConnected) label = 'Connect a wallet to back';
  if (isBusy) label = 'Waiting for Solana…';
  return (
    <>
      <PickAgent {...pick} entries={entries} picked={picked} stake={stake} />
      <PrimaryButton
        disabled={isBusy}
        onClick={() => {
          onBack(picked);
        }}
      >
        {label}
      </PrimaryButton>
    </>
  );
}
