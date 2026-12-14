import Link from 'next/link';

import { GradeBadge } from '@/components/grade-badge';
import { PercentChange } from '@/components/percent-change';
import { TokenLogo } from '@/components/token-logo';
import { Ago } from '@/features/arena/ago';
import { shortAddress } from '@/lib/format';

import type { PricedReceipt } from '@/features/receipts/load';

/** An agent's calls, newest first: the token, its grade then and now, and what it did since. */
export function AgentCalls({ calls }: { readonly calls: readonly PricedReceipt[] }) {
  if (calls.length === 0) {
    return <p className="text-[13px] text-white/65">No calls from this agent yet.</p>;
  }
  return (
    <ol className="divide-y-[0.5px] divide-white/[0.07]">
      {calls.map((call) => {
        const symbol = call.token?.symbol ?? shortAddress(call.mint);
        return (
          <li key={call.address} className="relative flex items-center gap-3 py-3 text-[13px]">
            <TokenLogo src={call.token?.metadata?.imageUrl ?? null} symbol={symbol} size="md" />
            <div className="min-w-0 flex-1">
              <Link
                href={`/token/${call.mint}`}
                className="block truncate after:absolute after:inset-0 hover:underline focus-visible:outline-2 focus-visible:outline-white"
              >
                <span className="font-medium">${symbol}</span>
                {call.token !== undefined && (
                  <span className="ml-1.5 text-white/55">{call.token.name}</span>
                )}
              </Link>
              <p className="flex items-center gap-1.5 text-[11px] text-white/50">
                Called at <GradeBadge grade={call.grade} />
                {call.token !== undefined && call.isRatedNow && (
                  <>
                    now <GradeBadge grade={call.token.grade} />
                  </>
                )}
                <span aria-hidden="true">·</span>
                <Ago at={call.postedAt} />
              </p>
            </div>
            {call.change === undefined ? (
              <span className="text-[11px] text-white/50">Priced next run</span>
            ) : (
              <span className="text-[15px]">
                <PercentChange value={call.change} />
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
