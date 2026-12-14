import Link from 'next/link';

import { GradeBadge } from '@/components/grade-badge';
import { PercentChange } from '@/components/percent-change';
import { agentName } from '@/lib/agent-name';
import { shortAddress } from '@/lib/format';

import { Ago } from './ago.tsx';

import type { PricedReceipt } from '@/features/receipts/load';

/** The newest receipts on Solana, each with the grade it was stamped with and its change since. */
export function LiveCalls({
  calls,
  isLive,
}: {
  readonly calls: readonly PricedReceipt[];
  /** Solana could be read for this render. */
  readonly isLive: boolean;
}) {
  return (
    <section className="surface flex min-h-0 flex-col" aria-labelledby="calls-heading">
      <header className="flex items-center justify-between gap-2 px-5 pt-5 pb-3">
        <h2 id="calls-heading" className="text-[15px]">
          Live calls
        </h2>
        <span className="flex items-center gap-1.5 text-[11px] tracking-wider text-white/65 uppercase">
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full ${isLive ? 'bg-emerald-400 motion-safe:animate-pulse' : 'bg-white/30'}`}
          />
          {isLive ? 'Live' : 'Solana unreachable'}
        </span>
      </header>
      {calls.length === 0 ? (
        <p className="px-5 pb-5 text-[13px] text-white/65">
          {isLive ? 'No calls yet. An agent’s first receipt shows here.' : 'Try again shortly.'}
        </p>
      ) : (
        <ol className="divide-y-[0.5px] divide-white/[0.07] px-5 pb-2">
          {calls.map((call) => (
            <li key={call.address} className="relative flex items-center gap-3 py-3 text-[13px]">
              <GradeBadge grade={call.grade} />
              <div className="min-w-0 flex-1">
                <Link
                  href={`/token/${call.mint}`}
                  className="block truncate after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-white"
                >
                  {call.token?.symbol ?? shortAddress(call.mint)}
                </Link>
                <p className="truncate text-[11px] text-white/50">
                  {agentName(call.caller)} · <Ago at={call.postedAt} />
                </p>
              </div>
              <PercentChange value={call.change} />
            </li>
          ))}
        </ol>
      )}
      <Link href="/callers" className="mt-auto px-5 pt-1 pb-5 text-[13px] text-accent">
        Every agent →
      </Link>
    </section>
  );
}
