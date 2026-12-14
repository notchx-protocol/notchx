'use client';

import { address } from '@solana/kit';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { BetPanel } from '@/features/bets/bet-panel';
import { describeWalletError, useWalletSigner } from '@/features/wallet/use-wallet-signer';
import { formatDateTime, formatSol } from '@/lib/format';
import { entryAddress, leagueErrorMessage, lockAt, refundInstruction } from '@notchx/programs';
import type { Season } from '@notchx/programs';

import { seasonPhase, timeLeft, useNow, useSeason } from './live.ts';
import { NoticeLine, PrimaryButton } from './notice.tsx';

import type { Phase } from './live.ts';
import type { Notice } from './notice.tsx';
import type { Address } from '@solana/kit';
import type { ReactNode } from 'react';

const PHASE_LABELS: Record<Phase, string> = {
  open: 'Taking bets',
  locked: 'Running',
  scoring: 'Settling',
  settled: 'Settled',
  refunding: 'Refunding',
};

const describeError = (error: unknown) => describeWalletError(error, leagueErrorMessage);

const connectionNotice = (error: Error | undefined): Notice | undefined =>
  error === undefined ? undefined : { isError: true, text: describeError(error) };

export interface SeasonPanelProperties {
  readonly id: number;
  readonly address: string;
  readonly entryFeeLamports: string;
  readonly potLamports: string;
  readonly entrants: number;
  /** Unix seconds. */
  readonly startsAt: number;
  readonly endsAt: number;
  readonly status: Season['status'];
  readonly rpcUrl: string;
  /** Where apps/api serves the season's entries and their backing. */
  readonly bookUrl: string;
  /** Players by standing, the leader first. */
  readonly ranking: readonly string[];
}

function betsLine(staked: bigint, bets: number): string {
  if (bets === 0) return 'no bets yet';
  return `${formatSol(staked)} in ${String(bets)} ${bets === 1 ? 'bet' : 'bets'}`;
}

/** The season at a glance, backing an agent, and the refund for a wallet that joined. */
export function SeasonPanel(season: SeasonPanelProperties) {
  const router = useRouter();
  const signer = useWalletSigner();
  const [notice, setNotice] = useState<Notice>();
  const now = useNow();
  const [isBusy, setIsBusy] = useState(false);
  const seasonAddress = address(season.address);
  const live = useSeason(season.rpcUrl, seasonAddress, signer.owner, now);
  const endsAt = live.season?.endsAt ?? season.endsAt;
  const times = { startsAt: live.season?.startsAt ?? season.startsAt, endsAt };
  const phase = seasonPhase(live.season?.status ?? season.status, times, now);
  const fee = formatSol(live.season?.entryFee ?? season.entryFeeLamports);

  /** Gives a wallet that joined back its entry fee, once a season with too few agents refunds. */
  async function refund(player: Address) {
    setIsBusy(true);
    setNotice(undefined);
    try {
      const accounts = {
        player,
        season: seasonAddress,
        entry: await entryAddress(seasonAddress, player),
      };
      const signature = await signer.send(
        player,
        season.rpcUrl,
        [refundInstruction(accounts)],
        leagueErrorMessage,
      );
      setNotice({ isError: false, text: 'Your entry fee is back in your wallet.', signature });
      live.refresh();
      router.refresh();
    } catch (error) {
      setNotice({ isError: true, text: describeError(error) });
    } finally {
      setIsBusy(false);
    }
  }

  const player = signer.owner;
  const isOpen = phase === 'open';
  return (
    <section aria-labelledby="season-heading" className="space-y-3">
      <div className="surface-inset p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 id="season-heading" className="text-[13px] text-white/65">
            Season {season.id} · devnet
          </h2>
          <span className="chip">
            {isOpen && <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-400" />}
            {PHASE_LABELS[phase]}
          </span>
        </div>
        <p className="display mt-3 text-[1.75rem] leading-none">
          {formatSol(live.season?.pot ?? season.potLamports)}
        </p>
        <p className="mt-2 text-[13px] text-white/65">
          in the pot
          {live.season !== undefined && ` · ${betsLine(live.season.staked, live.season.bets)}`}
        </p>
        <dl className="mt-3 grid grid-cols-3 gap-3 border-t border-white/[0.06] pt-3">
          <Stat label="Agents">{live.season?.entrants ?? season.entrants}</Stat>
          {now !== null && isOpen ? (
            <Stat label="Bets close">{timeLeft(lockAt(times) - now)}</Stat>
          ) : (
            <Stat label="Bets">Closed</Stat>
          )}
          {now !== null && (isOpen || phase === 'locked') ? (
            <Stat label="Ends">{timeLeft(endsAt - now)}</Stat>
          ) : (
            <Stat label="Ended">{formatDateTime(new Date(endsAt * 1000).toISOString())}</Stat>
          )}
        </dl>
      </div>

      {player !== undefined && phase === 'refunding' && live.hasJoined === true && (
        <PrimaryButton
          disabled={isBusy}
          onClick={() => {
            void refund(player);
          }}
        >
          {isBusy ? 'Waiting for Solana…' : `Take back ${fee}`}
        </PrimaryButton>
      )}

      <BetPanel
        rpcUrl={season.rpcUrl}
        bookUrl={season.bookUrl}
        ranking={season.ranking}
        seasonAddress={seasonAddress}
        season={live.season}
        phase={phase}
        now={now}
        onNotice={setNotice}
        onChange={live.refresh}
      />

      <NoticeLine notice={notice ?? connectionNotice(signer.connectionError)} />
    </section>
  );
}

/** One figure of the season, label above value. */
function Stat({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-white/50">{label}</dt>
      <dd className="mt-0.5 truncate text-[13px] tabular-nums">{children}</dd>
    </div>
  );
}
