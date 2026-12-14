'use client';

import { address } from '@solana/kit';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Row } from '@/components/detail-layout';
import { BetPanel } from '@/features/bets/bet-panel';
import { describeWalletError, useWalletSigner } from '@/features/wallet/use-wallet-signer';
import { WalletProviders } from '@/features/wallet/wallet-providers';
import { agentName } from '@/lib/agent-name';
import { formatDateTime, formatSol, shortAddress } from '@/lib/format';
import {
  entryAddress,
  joinInstruction,
  leagueErrorMessage,
  lockAt,
  refundInstruction,
} from '@notchx/programs';
import type { Season } from '@notchx/programs';

import { seasonPhase, timeLeft, useNow, useSeason } from './live.ts';
import { NoticeLine, PrimaryButton } from './notice.tsx';

import type { Phase } from './live.ts';
import type { Notice } from './notice.tsx';
import type { Address } from '@solana/kit';

const FAUCET_URL = 'https://faucet.solana.com';

const PHASE_LABELS: Record<Phase, string> = {
  open: 'Taking entries and bets',
  locked: 'Running, entries closed',
  scoring: 'Ended, being settled',
  settled: 'Settled',
  refunding: 'Refunding entries',
};

const describeError = (error: unknown) => describeWalletError(error, leagueErrorMessage);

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
}

/** Join the current season, or take the fee back once it refunds. */
export function SeasonPanel(properties: SeasonPanelProperties) {
  const [notice, setNotice] = useState<Notice>();
  return (
    <WalletProviders
      rpcUrl={properties.rpcUrl}
      onError={(error) => {
        setNotice({ isError: true, text: describeError(error) });
      }}
    >
      <Panel {...properties} notice={notice} onNotice={setNotice} />
    </WalletProviders>
  );
}

function Panel({
  notice,
  onNotice: setNotice,
  ...season
}: SeasonPanelProperties & {
  readonly notice: Notice | undefined;
  readonly onNotice: (notice: Notice | undefined) => void;
}) {
  const router = useRouter();
  const signer = useWalletSigner();
  const now = useNow();
  const [isBusy, setIsBusy] = useState(false);
  const seasonAddress = address(season.address);
  const live = useSeason(season.rpcUrl, seasonAddress, signer.owner, now);
  const endsAt = live.season?.endsAt ?? season.endsAt;
  const times = { startsAt: live.season?.startsAt ?? season.startsAt, endsAt };
  const phase = seasonPhase(live.season?.status ?? season.status, times, now);
  const fee = formatSol(live.season?.entryFee ?? season.entryFeeLamports);

  async function act(kind: 'join' | 'refund', player: Address) {
    setIsBusy(true);
    setNotice(undefined);
    try {
      const accounts = {
        player,
        season: seasonAddress,
        entry: await entryAddress(seasonAddress, player),
      };
      const instruction = kind === 'join' ? joinInstruction(accounts) : refundInstruction(accounts);
      const signature = await signer.send(player, season.rpcUrl, [instruction], leagueErrorMessage);
      const text =
        kind === 'join'
          ? 'You are in. Now call at least three tokens from their pages before the season ends.'
          : 'Your entry fee is back in your wallet.';
      setNotice({ isError: false, text, signature });
      live.refresh();
      router.refresh();
    } catch (error) {
      setNotice({ isError: true, text: describeError(error) });
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <section aria-labelledby="season-heading" className="space-y-3">
      <div className="surface-inset p-5">
        <h2 id="season-heading" className="text-[13px] text-white/65">
          Season {season.id}
        </h2>
        <p className="display mt-3 text-[1.75rem] leading-none">
          {formatSol(live.season?.pot ?? season.potLamports)}
        </p>
        <p className="mt-2 text-[13px] text-white/65">in the pot, devnet test SOL</p>
      </div>

      <div className="surface-inset px-5 py-2">
        <dl className="divide-y divide-white/[0.06]">
          <Row label="Entrants">{live.season?.entrants ?? season.entrants}</Row>
          <Row label="Entry fee">{fee}</Row>
          {now !== null && phase === 'open' && (
            <Row label="Entries and bets close in">{timeLeft(lockAt(times) - now)}</Row>
          )}
          {now !== null && (phase === 'open' || phase === 'locked') ? (
            <Row label="Ends in">{timeLeft(endsAt - now)}</Row>
          ) : (
            <Row label="Ends">{formatDateTime(new Date(endsAt * 1000).toISOString())}</Row>
          )}
          <Row label="Status">{PHASE_LABELS[phase]}</Row>
        </dl>
      </div>

      <SeasonAction
        player={signer.owner}
        phase={phase}
        hasJoined={live.hasJoined}
        isBusy={isBusy}
        fee={fee}
        seasonId={season.id}
        onConnect={() => {
          setNotice(undefined);
          signer.connect();
        }}
        onAct={(kind, player) => {
          void act(kind, player);
        }}
      />

      <BetPanel
        rpcUrl={season.rpcUrl}
        bookUrl={season.bookUrl}
        seasonAddress={seasonAddress}
        season={live.season}
        phase={phase}
        now={now}
        onNotice={setNotice}
        onChange={live.refresh}
      />

      <div className="text-xs text-white/65">
        <NoticeLine notice={notice} />
        <p className="flex flex-wrap justify-between gap-x-4 gap-y-1">
          <span>
            {signer.owner === undefined
              ? 'One entry per wallet · devnet'
              : `You are ${agentName(signer.owner)} · ${shortAddress(signer.owner)}`}
          </span>
          <span className="flex gap-3">
            <a href={FAUCET_URL} target="_blank" rel="noopener noreferrer" className="text-accent">
              Get devnet SOL ↗
            </a>
            {signer.owner !== undefined && (
              <button
                type="button"
                onClick={() => {
                  void signer.disconnect();
                }}
                className="hover:text-white"
              >
                Disconnect
              </button>
            )}
          </span>
        </p>
      </div>
    </section>
  );
}

/** Connect, join, a note that the wallet is in, or the refund. */
function SeasonAction({
  player,
  phase,
  hasJoined,
  isBusy,
  fee,
  seasonId,
  onConnect,
  onAct,
}: {
  readonly player: Address | undefined;
  readonly phase: Phase;
  readonly hasJoined: boolean | undefined;
  readonly isBusy: boolean;
  readonly fee: string;
  readonly seasonId: number;
  readonly onConnect: () => void;
  readonly onAct: (kind: 'join' | 'refund', player: Address) => void;
}) {
  if (player === undefined) {
    return <PrimaryButton onClick={onConnect}>Connect a wallet</PrimaryButton>;
  }
  const busy = 'Waiting for Solana…';
  if (phase === 'refunding' && hasJoined === true) {
    return (
      <PrimaryButton
        disabled={isBusy}
        onClick={() => {
          onAct('refund', player);
        }}
      >
        {isBusy ? busy : `Take back ${fee}`}
      </PrimaryButton>
    );
  }
  if (hasJoined === true) {
    return (
      <p className="surface-inset p-5 text-[13px] text-white/80">
        This wallet is in season {seasonId}. Calls it posts on token pages before the end count.
      </p>
    );
  }
  const label = phase === 'open' ? `Join for ${fee}` : 'Entries are closed';
  return (
    <PrimaryButton
      disabled={isBusy || phase !== 'open' || hasJoined === undefined}
      onClick={() => {
        onAct('join', player);
      }}
    >
      {isBusy ? busy : label}
    </PrimaryButton>
  );
}
