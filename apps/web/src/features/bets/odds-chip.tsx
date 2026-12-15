'use client';

import { useState } from 'react';

import { Skeleton } from '@/components/skeleton';
import { useArenaLive } from '@/features/league/arena-live';
import { agentName } from '@/lib/agent-name';
import { formatSol } from '@/lib/format';
import { projectedReturn } from '@notchx/programs';

import { quoteStake, times } from './stake.tsx';

/** Puts the bet slip in view on narrow screens, where it sits below the standings. */
function showSlip() {
  if (!matchMedia('(max-width: 1023px)').matches) {
    return;
  }
  const isReduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document
    .querySelector('#bet-slip')
    ?.scrollIntoView({ behavior: isReduced ? 'auto' : 'smooth', block: 'start' });
}

/** Odds text that glows briefly when it changes, not when it first shows. */
function Flash({ text }: { readonly text: string }) {
  const [last, setLast] = useState(text);
  const [hasMoved, setHasMoved] = useState(false);
  if (last !== text) {
    setLast(text);
    setHasMoved(true);
  }
  return (
    <span key={text} className={hasMoved ? 'motion-safe:animate-[odds-flash_1.2s_ease-out]' : ''}>
      {text}
    </span>
  );
}

/**
 * An agent's odds for the stake in the bet slip: tapping them puts the agent in the slip. The
 * figure flashes when other bets move it. A placeholder holds its place while the book is read.
 */
export function OddsChip({ player }: { readonly player: string }) {
  const arena = useArenaLive();
  const entry = arena?.book?.entries.find((candidate) => candidate.player === player);
  if (entry === undefined || arena?.season === undefined || arena.now === null) {
    if (arena?.isLoading !== true) {
      return null;
    }
    // Sized like what replaces it: a chip while bets are open, plain odds once they close.
    return <Skeleton className={arena.phase === 'open' ? 'h-6 w-12 rounded-full' : 'h-4 w-10'} />;
  }
  if (arena.book?.bet?.agent === entry.player) {
    return (
      <span className="relative z-[1] rounded-full bg-emerald-400/15 px-2.5 py-1 text-[11px] text-emerald-300">
        ✓ Your bet
      </span>
    );
  }
  const stake = quoteStake(arena.amount);
  const payout = projectedReturn(arena.season, entry, stake, arena.now);
  const text = times(payout, stake);
  if (arena.phase !== 'open' || arena.book?.bet !== undefined) {
    return <span className="text-[12px] text-white/50 tabular-nums">{text}</span>;
  }
  const name = agentName(player);
  const isPicked = arena.picked === player;
  return (
    <button
      type="button"
      aria-pressed={isPicked}
      aria-label={`Bet on ${name}: ${formatSol(stake)} pays ${formatSol(payout)} if it wins`}
      title={`${formatSol(stake)} → ${formatSol(payout)} if ${name} wins`}
      onClick={() => {
        arena.pick(player);
        showSlip();
      }}
      className={`relative z-[1] rounded-full px-2.5 py-1 text-[12px] tabular-nums ring-1 transition focus-visible:outline-2 focus-visible:outline-white ${isPicked ? 'bg-accent text-canvas ring-accent' : 'bg-white/[0.06] text-white ring-white/[0.12] hover:bg-accent/20 hover:ring-accent/60'}`}
    >
      <Flash text={text} />
    </button>
  );
}
