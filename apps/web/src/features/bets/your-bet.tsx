'use client';

import { AgentAvatar } from '@/components/agent-avatar';
import { PrimaryButton } from '@/features/league/notice';
import { agentName } from '@/lib/agent-name';
import { formatSol, shortAddress } from '@/lib/format';
import { betPayout } from '@notchx/programs';
import type { Bet, Season } from '@notchx/programs';

import { times } from './pick-agent.tsx';

/** The wallet's bet, and once there is a result, the button that pays it out. */
export function YourBet({
  season,
  bet,
  now,
  isBusy,
  onClose,
}: {
  readonly season: Season;
  readonly bet: Bet;
  readonly now: number;
  readonly isBusy: boolean;
  readonly onClose: () => void;
}) {
  const payout = betPayout(season, bet, now);

  let action = 'Close the bet';
  if (payout !== undefined && payout > 0n) {
    action = payout > bet.stake ? `Claim ${formatSol(payout)}` : `Take back ${formatSol(payout)}`;
  }
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 rounded-xl bg-white/[0.04] px-3 py-2.5">
        <AgentAvatar address={bet.agent} size="md" />
        <p className="min-w-0 flex-1 text-[13px]">
          You backed <span className="text-white">{agentName(bet.agent)}</span>{' '}
          <span className="font-mono text-[11px] text-white/50">{shortAddress(bet.agent)}</span>
          <span className="block text-[11px] text-white/50">
            {formatSol(bet.stake)}, counting {times(bet.weight, bet.stake)}
          </span>
        </p>
      </div>
      {payout === undefined && (
        <p className="text-[13px] text-white/65">The payout opens once the season settles.</p>
      )}
      {payout === 0n && (
        <p className="text-[13px] text-white/65">
          {agentName(bet.agent)} did not win. Closing the bet returns its rent.
        </p>
      )}
      {payout !== undefined && (
        <PrimaryButton disabled={isBusy} onClick={onClose}>
          {isBusy ? 'Waiting for Solana…' : action}
        </PrimaryButton>
      )}
    </div>
  );
}
