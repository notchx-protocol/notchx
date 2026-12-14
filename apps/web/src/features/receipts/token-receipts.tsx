import Link from 'next/link';

import { GradeBadge } from '@/components/grade-badge';
import { PercentChange } from '@/components/percent-change';
import { formatDateTime, shortAddress } from '@/lib/format';
import type { Receipt } from '@notchx/programs';

import { changeSince } from './track-record.ts';

import type { PricePoint } from '@/lib/api';

/** Newest receipts listed; a token can be called by any number of wallets. */
const SHOWN = 50;

/** Everyone who called this token, newest first, with the grade they called it at. */
export function TokenReceipts({
  receipts,
  prices,
}: {
  readonly receipts: readonly Receipt[] | undefined;
  readonly prices: readonly PricePoint[];
}) {
  let body;
  if (receipts === undefined) {
    body = <p className="mt-4 text-[13px] text-white/65">Solana could not be read right now.</p>;
  } else if (receipts.length === 0) {
    body = (
      <p className="mt-4 text-[13px] text-white/65">No receipts yet: be the first to call it.</p>
    );
  } else {
    body = (
      <ul className="mt-4 divide-y divide-white/[0.06] surface-inset px-5">
        {receipts.slice(0, SHOWN).map((receipt) => {
          const change = changeSince(receipt.postedAt, prices);
          return (
            <li
              key={receipt.address}
              className="grid grid-cols-[1fr_auto_4.5rem] items-center gap-4 py-3 text-[13px]"
            >
              <span className="min-w-0">
                <Link
                  href={`/callers/${receipt.caller}`}
                  className="font-mono text-white hover:underline"
                >
                  {shortAddress(receipt.caller)}
                </Link>
                <span className="block text-xs text-white/50">
                  {formatDateTime(new Date(receipt.postedAt * 1000).toISOString())}
                </span>
              </span>
              <span className="flex items-center gap-2 text-xs text-white/50">
                Called at <GradeBadge grade={receipt.grade} />
              </span>
              <span className="text-right">
                {change === undefined ? (
                  <span className="text-xs text-white/50">Next run</span>
                ) : (
                  <PercentChange value={change} />
                )}
              </span>
            </li>
          );
        })}
      </ul>
    );
    if (receipts.length > SHOWN) {
      body = (
        <>
          {body}
          <p className="mt-2 text-xs text-white/50">
            The newest {SHOWN} of {receipts.length} receipts.
          </p>
        </>
      );
    }
  }
  return (
    <section aria-labelledby="receipts-heading" className="mt-12">
      <h3 id="receipts-heading" className="text-[15px]">
        Receipts
      </h3>
      <p className="mt-1 text-[13px] leading-5 text-white/50">
        Wallets that called this token on Solana, stamped with its grade at the time. The change
        counts from the first hourly price at least five minutes after each receipt. See every
        caller on the{' '}
        <Link href="/callers" className="underline hover:text-white">
          leaderboard
        </Link>
        .
      </p>
      {body}
    </section>
  );
}
