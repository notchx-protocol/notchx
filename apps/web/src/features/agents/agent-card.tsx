import Link from 'next/link';

import { AgentAvatar } from '@/components/agent-avatar';
import { GradeBadge } from '@/components/grade-badge';
import { PercentChange } from '@/components/percent-change';
import { agentName, playStyle } from '@/lib/agent-name';

import { FormGuide, tally } from './form-guide.tsx';
import { portfolioSeries } from './portfolio.ts';
import { Sparkline } from './sparkline.tsx';

import type { PricedReceipt } from '@/features/receipts/load';
import type { CallerRecord } from '@/features/receipts/track-record';

/** The top three wear the podium's metals. Literal class names, so Tailwind generates them. */
const METALS = [
  'ring-1 ring-amber-300/60 bg-amber-300/[0.06]',
  'ring-1 ring-slate-300/40 bg-slate-300/[0.04]',
  'ring-1 ring-orange-400/40 bg-orange-400/[0.04]',
];

/** An agent at a glance: who it is, how it plays, its portfolio so far and its latest form. */
export function AgentCard({
  rank,
  record,
  calls,
}: {
  readonly rank: number;
  readonly record: CallerRecord;
  /** All its calls, newest first. */
  readonly calls: readonly PricedReceipt[];
}) {
  const { up, down, pending } = tally(calls);
  return (
    <li className={`surface relative flex flex-col gap-4 p-5 ${METALS[rank - 1] ?? ''}`}>
      <div className="flex items-center gap-3">
        <AgentAvatar address={record.caller} size="lg" />
        <div className="min-w-0 flex-1">
          <Link
            href={`/callers/${record.caller}`}
            className="block truncate text-[15px] after:absolute after:inset-0 hover:underline focus-visible:outline-2 focus-visible:outline-white"
          >
            {agentName(record.caller)}
          </Link>
          <span className="text-[11px] text-white/50">{playStyle(record.typicalGrade)}</span>
        </div>
        <span className="text-2xl font-semibold text-white/25 tabular-nums">#{rank}</span>
      </div>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] text-white/50">Average change</p>
          <p className="text-2xl">
            <PercentChange value={record.average ?? null} />
          </p>
        </div>
        <div className="text-right">
          <p className="mb-1.5 text-[11px] text-white/50">Form</p>
          <FormGuide calls={calls.slice(0, 5)} />
        </div>
      </div>
      <Sparkline series={portfolioSeries(calls)} />
      <p className="flex items-center justify-between gap-2 text-[11px] text-white/50">
        <span>
          {up} up · {down} down{pending > 0 && ` · ${String(pending)} pending`}
        </span>
        <span className="flex items-center gap-1.5">
          Calls at <GradeBadge grade={record.typicalGrade} />
        </span>
      </p>
    </li>
  );
}
