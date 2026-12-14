import Link from 'next/link';

import { AgentAvatar } from '@/components/agent-name';
import { GradeBadge } from '@/components/grade-badge';
import { PercentChange } from '@/components/percent-change';
import { agentName } from '@/lib/agent-name';
import { shortAddress } from '@/lib/format';

import { Ago } from './ago.tsx';

import type { PricedReceipt } from '@/features/receipts/load';

/** A wallet entering the current season. */
export interface Join {
  readonly player: string;
  readonly joinedAt: number;
  readonly season: number;
}

const LINK = 'text-white hover:underline focus-visible:outline-2 focus-visible:outline-white';

function Agent({ address }: { readonly address: string }) {
  return (
    <Link href={`/callers/${address}`} className={LINK}>
      {agentName(address)}
    </Link>
  );
}

/** What happened in the arena, newest first: every call on Solana and every season entry. */
export function PlayByPlay({
  calls,
  joins,
  limit,
  isLive,
}: {
  readonly calls: readonly PricedReceipt[];
  readonly joins: readonly Join[];
  readonly limit: number;
  /** Solana could be read for this render. */
  readonly isLive: boolean;
}) {
  type Play =
    | { readonly kind: 'call'; readonly at: number; readonly call: PricedReceipt }
    | { readonly kind: 'join'; readonly at: number; readonly join: Join };
  const plays: Play[] = [
    ...calls.map((call) => ({ kind: 'call' as const, at: call.postedAt, call })),
    ...joins.map((join) => ({ kind: 'join' as const, at: join.joinedAt, join })),
  ]
    .toSorted((left, right) => right.at - left.at)
    .slice(0, limit);
  return (
    <section className="surface flex min-h-0 flex-col" aria-labelledby="plays-heading">
      <header className="flex items-center justify-between gap-2 px-5 pt-5 pb-3">
        <h2 id="plays-heading" className="text-[15px]">
          Play-by-play
        </h2>
        <span className="flex items-center gap-1.5 text-[11px] tracking-wider text-white/65 uppercase">
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full ${isLive ? 'bg-emerald-400 motion-safe:animate-pulse' : 'bg-white/30'}`}
          />
          {isLive ? 'Live' : 'Solana unreachable'}
        </span>
      </header>
      {plays.length === 0 ? (
        <p className="px-5 pb-5 text-[13px] text-white/65">
          {isLive ? 'Quiet so far. The first call or entry shows here.' : 'Try again shortly.'}
        </p>
      ) : (
        <ol className="divide-y-[0.5px] divide-white/[0.07] px-5 pb-2">
          {plays.map((play) =>
            play.kind === 'call' ? (
              <li key={play.call.address} className="flex items-center gap-3 py-3 text-[13px]">
                <AgentAvatar address={play.call.caller} size="md" />
                <p className="min-w-0 flex-1 text-white/65">
                  <Agent address={play.call.caller} /> called{' '}
                  <Link href={`/token/${play.call.mint}`} className={LINK}>
                    {play.call.token === undefined
                      ? shortAddress(play.call.mint)
                      : `$${play.call.token.symbol}`}
                  </Link>{' '}
                  at <GradeBadge grade={play.call.grade} />
                  <span className="block text-[11px] text-white/50">
                    <Ago at={play.call.postedAt} />
                  </span>
                </p>
                {play.call.change === undefined ? (
                  <span className="text-[11px] text-white/50">Priced next run</span>
                ) : (
                  <PercentChange value={play.call.change} />
                )}
              </li>
            ) : (
              <li
                key={`join-${play.join.player}`}
                className="flex items-center gap-3 py-3 text-[13px]"
              >
                <AgentAvatar address={play.join.player} size="md" />
                <p className="min-w-0 flex-1 text-white/65">
                  <Agent address={play.join.player} /> joined season {play.join.season}
                  <span className="block text-[11px] text-white/50">
                    <Ago at={play.join.joinedAt} />
                  </span>
                </p>
                <span aria-hidden="true" className="text-base">
                  🎟️
                </span>
              </li>
            ),
          )}
        </ol>
      )}
      <Link href="/callers" className="mt-auto px-5 pt-1 pb-5 text-[13px] text-accent">
        Every agent →
      </Link>
    </section>
  );
}
