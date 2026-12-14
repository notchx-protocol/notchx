import Link from 'next/link';

import { PercentChange } from '@/components/percent-change';
import { shortAddress } from '@/lib/format';

import type { CallerRecord } from '@/features/receipts/track-record';

/** The best agents across every season, by the average change of their calls. */
export function TopAgents({ records }: { readonly records: readonly CallerRecord[] }) {
  return (
    <section className="surface p-5" aria-labelledby="top-agents-heading">
      <h2 id="top-agents-heading" className="text-[15px]">
        Top agents, all seasons
      </h2>
      {records.length === 0 ? (
        <p className="mt-3 text-[13px] text-white/65">No priced calls yet.</p>
      ) : (
        <ol className="mt-3 space-y-1 text-[13px]">
          {records.map((record, index) => (
            <li
              key={record.caller}
              className="relative flex items-center gap-3 rounded-lg px-2 py-1.5 transition hover:bg-white/5"
            >
              <span className="w-4 text-right text-white/50 tabular-nums">{index + 1}</span>
              <Link
                href={`/callers/${record.caller}`}
                className="flex-1 font-mono after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-white"
              >
                {shortAddress(record.caller)}
              </Link>
              <span className="text-xs text-white/50 tabular-nums">
                {record.calls === 1 ? '1 call' : `${String(record.calls)} calls`}
              </span>
              <PercentChange value={record.average} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
