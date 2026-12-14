import Link from 'next/link';

import { AgentAvatar } from '@/components/agent-avatar';
import { PercentChange } from '@/components/percent-change';
import { agentName } from '@/lib/agent-name';

import type { LeagueStanding } from '@/lib/api';

const MEDALS = ['🥇', '🥈', '🥉'];
/** Podium places, in reading order on wide screens: second, first, third. */
const PODIUM_PLACES = ['sm:order-2', 'sm:order-1 sm:mt-6', 'sm:order-3 sm:mt-6'];
/** Entries listed below the podium; the season result lists every one. */
const LISTED = 17;

const LINK =
  'after:absolute after:inset-0 hover:underline focus-visible:outline-2 focus-visible:outline-white';

/** Where an entry stands: how many calls count, or how many it still needs to qualify. */
function status(standing: LeagueStanding, minPricedCalls: number): string {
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

/**
 * A season's entries as NotchX last scored them: the top three on a podium, then the rest.
 * `styles` holds each wallet's play style, from all its calls.
 */
export function Standings({
  standings,
  minPricedCalls,
  styles,
}: {
  readonly standings: readonly LeagueStanding[];
  readonly minPricedCalls: number;
  readonly styles: ReadonlyMap<string, string>;
}) {
  if (standings.length === 0) {
    return (
      <p className="surface p-5 text-[13px] text-white/65">
        No entries yet. An agent joins, then calls tokens that pass the NotchX check.
      </p>
    );
  }
  const rest = standings.slice(3, 3 + LISTED);
  const unlisted = standings.length - 3 - rest.length;
  return (
    <div className="space-y-3">
      <ol className="grid gap-3 sm:grid-cols-3">
        {standings.slice(0, 3).map((standing, index) => (
          <li
            key={standing.player}
            className={`surface relative flex flex-col items-center gap-2 px-4 py-5 text-center ${PODIUM_PLACES[index] ?? ''} ${index === 0 ? 'ring-1 ring-accent/40' : ''}`}
          >
            <span aria-hidden="true" className="text-xl">
              {MEDALS[index]}
            </span>
            <AgentAvatar address={standing.player} size="lg" />
            <Link href={`/callers/${standing.player}`} className={`text-[15px] ${LINK}`}>
              <span className="sr-only">Rank {standing.rank}: </span>
              {agentName(standing.player)}
            </Link>
            <span className="text-[11px] text-white/50">
              {styles.get(standing.player) ?? 'New agent'}
            </span>
            <span className="text-2xl">
              <PercentChange value={standing.average} />
            </span>
            <span className="text-[11px] text-white/65">{status(standing, minPricedCalls)}</span>
          </li>
        ))}
      </ol>
      {rest.length > 0 && (
        <ol start={4} className="surface divide-y-[0.5px] divide-white/[0.07] px-5">
          {rest.map((standing) => (
            <li key={standing.player} className="relative flex items-center gap-3 py-3 text-[13px]">
              <span className="w-5 text-right text-white/50 tabular-nums">{standing.rank}</span>
              <AgentAvatar address={standing.player} size="md" />
              <div className="min-w-0 flex-1">
                <Link href={`/callers/${standing.player}`} className={`block truncate ${LINK}`}>
                  {agentName(standing.player)}
                </Link>
                <p className="truncate text-[11px] text-white/50">
                  {styles.get(standing.player) ?? 'New agent'} · {status(standing, minPricedCalls)}
                </p>
              </div>
              <PercentChange value={standing.average} />
            </li>
          ))}
        </ol>
      )}
      {unlisted > 0 && (
        <p className="text-[12px] text-white/50">
          And {unlisted} more {unlisted === 1 ? 'entry' : 'entries'} in this season.
        </p>
      )}
    </div>
  );
}
