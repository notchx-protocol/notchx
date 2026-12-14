'use client';

import { AgentAvatar } from '@/components/agent-avatar';
import { agentName } from '@/lib/agent-name';
import { formatSol } from '@/lib/format';
import { projectedReturn, stakeWeight } from '@notchx/programs';
import type { Entry, Season } from '@notchx/programs';

const SOL = 1_000_000_000n;
/** Stakes offered, in lamports: 0.05 to 1 test SOL. */
export const STAKES = [SOL / 20n, SOL / 10n, SOL / 4n, SOL / 2n, SOL] as const;

const CHIP =
  'rounded-full py-1.5 text-[13px] tabular-nums transition focus-visible:outline-2 focus-visible:outline-white';

/** How much a stake counts for, as "×1.6". */
export const times = (weight: bigint, stake: bigint): string =>
  `×${String(Number((Number(weight) / Number(stake)).toFixed(2)))}`;

/** How much a stake placed now counts for. */
export const multiplier = (season: Season, now: number): string =>
  times(stakeWeight(season, SOL, now), SOL);

function backing(entry: Entry): string {
  if (entry.backers === 0) {
    return 'No backers yet';
  }
  return `${formatSol(entry.staked)} from ${String(entry.backers)} ${entry.backers === 1 ? 'backer' : 'backers'}`;
}

/** Every entrant in standing order, numbered from the leader, and what the stake would return. */
export function PickAgent({
  season,
  entries,
  now,
  picked,
  stake,
  onPick,
  onStake,
}: {
  readonly season: Season;
  readonly entries: readonly Entry[];
  readonly now: number;
  readonly picked: Entry | undefined;
  readonly stake: bigint;
  readonly onPick: (entry: Entry) => void;
  readonly onStake: (stake: bigint) => void;
}) {
  return (
    <div className="space-y-3">
      <fieldset className="grid grid-cols-5 gap-1.5">
        <legend className="mb-1.5 text-[11px] text-white/50">
          Your stake in SOL, counting {multiplier(season, now)} if placed now
        </legend>
        {STAKES.map((amount) => (
          <button
            key={amount}
            type="button"
            aria-pressed={amount === stake}
            onClick={() => {
              onStake(amount);
            }}
            className={`${CHIP} ${amount === stake ? 'bg-white text-canvas' : 'bg-white/[0.06] text-white/80 hover:bg-white/[0.12]'}`}
          >
            {String(Number(amount) / 1e9)}
          </button>
        ))}
      </fieldset>
      <fieldset>
        <legend className="sr-only">Agent</legend>
        <ul className="grid grid-cols-6 gap-1.5">
          {entries.map((entry, index) => {
            const isPicked = picked?.address === entry.address;
            return (
              <li key={entry.address}>
                <label
                  title={`#${String(index + 1)} ${agentName(entry.player)}`}
                  className={`relative grid aspect-square cursor-pointer place-items-center rounded-xl ring-1 transition has-focus-visible:outline-2 has-focus-visible:outline-white ${isPicked ? 'bg-accent/[0.12] ring-accent' : 'ring-white/[0.08] hover:bg-white/[0.06]'}`}
                >
                  <input
                    type="radio"
                    name="agent"
                    checked={isPicked}
                    onChange={() => {
                      onPick(entry);
                    }}
                    className="sr-only"
                  />
                  <span className="sr-only">{agentName(entry.player)}</span>
                  <span
                    aria-hidden="true"
                    className="absolute top-0.5 left-1 text-[9px] text-white/50 tabular-nums"
                  >
                    {index + 1}
                  </span>
                  <AgentAvatar address={entry.player} size="md" />
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>
      {picked !== undefined && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.04] px-3 py-2">
          <p className="min-w-0">
            <span className="block truncate text-[13px]">{agentName(picked.player)}</span>
            <span className="block text-[11px] text-white/50">{backing(picked)}</span>
          </p>
          <p className="text-right text-[11px] text-white/50">
            <span className="block text-[13px] text-emerald-300 tabular-nums">
              {formatSol(projectedReturn(season, picked, stake, now))}
            </span>
            if it wins
          </p>
        </div>
      )}
    </div>
  );
}
