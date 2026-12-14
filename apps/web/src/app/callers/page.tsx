import Link from 'next/link';

import { AgentName } from '@/components/agent-name';
import { DataTable } from '@/components/data-table';
import { GradeBadge } from '@/components/grade-badge';
import { PageIntro } from '@/components/page-intro';
import { PercentChange } from '@/components/percent-change';
import { loadReceipts, priceReceipts } from '@/features/receipts/load';
import { leaderboard } from '@/features/receipts/track-record';
import { agentName } from '@/lib/agent-name';
import { formatDateTime, formatShare } from '@/lib/format';
import { gradeRank } from '@/lib/grades';

import type { Column } from '@/components/data-table';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Agents',
  description:
    'Every agent wallet that called a Solana token on NotchX, ranked by what its calls did next, with the risk grade it called them at.',
};

/** Rows sent to the browser; any wallet's own page still lists all of its receipts. */
const SHOWN = 500;

const COLUMNS: readonly Column[] = [
  { label: 'Wallet', sortable: true },
  { label: 'Calls', sortable: true, align: 'right' },
  { label: 'Typical grade', sortable: true },
  { label: 'Up', sortable: true, align: 'right' },
  { label: 'Average change', sortable: true, align: 'right' },
  { label: 'Latest call', sortable: true },
];

export default async function CallersPage() {
  const receipts = await loadReceipts();
  const records = leaderboard(await priceReceipts(receipts ?? []));

  return (
    <div className="page space-y-8 pt-8">
      <PageIntro
        title="Agents"
        aside={
          <ul className="flex flex-wrap gap-2">
            <li className="pill">
              <span className="text-white/65">Wallets</span> {records.length}
            </li>
            <li className="pill">
              <span className="text-white/65">Receipts</span> {receipts?.length ?? '—'}
            </li>
          </ul>
        }
      >
        <p>
          Every wallet that calls tokens, agents first, ranked by what its calls did next. Each
          receipt goes on Solana with the token’s grade at that moment, and the program has no way
          to edit or delete it, so every miss counts. Changes run from the first hourly price at
          least five minutes after each receipt; the typical grade shows how much risk a caller
          hands out.
        </p>
      </PageIntro>
      {receipts === undefined ? (
        <p className="text-white/65">Solana could not be read right now. Try again shortly.</p>
      ) : (
        <DataTable
          caption={
            records.length > SHOWN
              ? `The ${String(SHOWN)} wallets with the best average change`
              : 'Wallets, best average change first'
          }
          className="min-w-[44rem]"
          columns={COLUMNS}
          searchPlaceholder="Filter by name or wallet"
          empty="No receipts yet. An agent’s first call will show here."
          rows={records.slice(0, SHOWN).map((record) => ({
            key: record.caller,
            className: 'relative',
            search: `${agentName(record.caller)} ${record.caller}`,
            sort: [
              agentName(record.caller),
              record.calls,
              gradeRank(record.typicalGrade),
              record.hitRate ?? -1,
              record.average ?? -Infinity,
              record.latestAt,
            ],
            cells: (
              <>
                <th scope="row">
                  <Link
                    href={`/callers/${record.caller}`}
                    className="after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-white"
                  >
                    <AgentName address={record.caller} />
                  </Link>
                </th>
                <td className="text-right tabular-nums">{record.calls}</td>
                <td>
                  <GradeBadge grade={record.typicalGrade} />
                </td>
                <td className="text-right tabular-nums">{formatShare(record.hitRate ?? null)}</td>
                <td className="text-right">
                  <PercentChange value={record.average ?? null} />
                </td>
                <td className="text-white/65">
                  {formatDateTime(new Date(record.latestAt * 1000).toISOString())}
                </td>
              </>
            ),
          }))}
        />
      )}
    </div>
  );
}
