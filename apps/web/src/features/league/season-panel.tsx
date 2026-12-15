'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Countdown } from '@/components/countdown';
import { Skeleton } from '@/components/skeleton';
import { BetPanel } from '@/features/bets/bet-panel';
import { describeWalletError, useWalletSigner } from '@/features/wallet/use-wallet-signer';
import { formatDateTime, formatSol } from '@/lib/format';
import { entryAddress, leagueErrorMessage, lockAt, refundInstruction } from '@notchx/programs';

import { useArenaLive } from './arena-live.tsx';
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

/** The API's hourly figures, shown until Solana answers. */
export interface SeasonPanelProperties {
  readonly id: number;
  readonly entryFeeLamports: string;
  readonly potLamports: string;
  readonly entrants: number;
  /** Unix seconds. */
  readonly startsAt: number;
  readonly endsAt: number;
}

function betsLine(staked: bigint, bets: number): string {
  if (bets === 0) return 'no bets yet';
  return `${formatSol(staked)} in ${String(bets)} ${bets === 1 ? 'bet' : 'bets'}`;
}

/**
 * The season at a glance, the bet slip, and the refund for a wallet that joined. Inside
 * ArenaLive, which reads the season from Solana.
 */
export function SeasonPanel(season: SeasonPanelProperties) {
  const router = useRouter();
  const signer = useWalletSigner();
  const [notice, setNotice] = useState<Notice>();
  const [isBusy, setIsBusy] = useState(false);
  const arena = useArenaLive();
  if (arena === undefined) {
    return null;
  }
  const { now, phase, seasonAddress } = arena;
  const live = arena;
  const endsAt = live.season?.endsAt ?? season.endsAt;
  const times = { startsAt: live.season?.startsAt ?? season.startsAt, endsAt };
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
        live.rpcUrl,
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
          {now === null ? (
            <Skeleton className="h-6 w-20 rounded-full" />
          ) : (
            <span className="chip">
              {isOpen && (
                <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-400" />
              )}
              {PHASE_LABELS[phase]}
            </span>
          )}
        </div>
        <p className="display mt-3 text-[1.75rem] leading-none">
          {formatSol(live.season?.pot ?? season.potLamports)}
        </p>
        <p className="mt-2 text-[13px] text-white/65">
          in the pot
          {live.season !== undefined && ` · ${betsLine(live.season.staked, live.season.bets)}`}
          {live.season === undefined && live.isLoading && (
            <>
              {' · '}
              <Skeleton className="h-3 w-24" />
            </>
          )}
        </p>
        <dl className="mt-3 grid grid-cols-3 gap-3 border-t border-white/[0.06] pt-3">
          <Stat label="Agents">{live.season?.entrants ?? season.entrants}</Stat>
          {now === null && (
            <>
              <StatSkeleton />
              <StatSkeleton />
            </>
          )}
          {now !== null &&
            (isOpen ? (
              <Stat label="Bets close">
                <Countdown until={lockAt(times)} />
              </Stat>
            ) : (
              <Stat label="Bets">Closed</Stat>
            ))}
          {now !== null &&
            (isOpen || phase === 'locked' ? (
              <Stat label="Ends">
                <Countdown until={endsAt} />
              </Stat>
            ) : (
              <Stat label="Ended">{formatDateTime(new Date(endsAt * 1000).toISOString())}</Stat>
            ))}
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

      <BetPanel onNotice={setNotice} />

      <NoticeLine notice={notice ?? connectionNotice(signer.connectionError)} />
    </section>
  );
}

/** A figure's place until the clock is read: its label and value depend on the time. */
function StatSkeleton() {
  return (
    <div className="min-w-0">
      <Skeleton className="block h-3 w-12" />
      <Skeleton className="mt-1.5 block h-3.5 w-16" />
    </div>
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
