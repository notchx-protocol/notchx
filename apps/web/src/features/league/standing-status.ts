import type { LeagueStanding } from '@/lib/api';

/** Where an entry stands: how many calls count, or how many it still needs to qualify. */
export function standingStatus(standing: LeagueStanding, minPricedCalls: number): string {
  const pending =
    standing.calls > standing.pricedCalls
      ? ` +${String(standing.calls - standing.pricedCalls)} pending`
      : '';
  if (standing.eligible) {
    return `${String(standing.pricedCalls)} calls${pending}`;
  }
  const needed = minPricedCalls - standing.pricedCalls;
  return `Needs ${String(needed)} more ${needed === 1 ? 'call' : 'calls'}${pending}`;
}
