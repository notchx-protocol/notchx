import Link from 'next/link';

import { DataTable } from '@/components/data-table';
import { GradeBadge } from '@/components/grade-badge';
import { PageIntro } from '@/components/page-intro';
import { TokenLogo } from '@/components/token-logo';
import { env } from '@/env';
import { getActions } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { gradeRank } from '@/lib/grades';

import type { Column, Facet } from '@/components/data-table';
import type { Metadata } from 'next';

const FEED_URL = new URL('/v1/actions/feed', env.NOTCHX_PUBLIC_API_URL).href;

export const metadata: Metadata = {
  title: 'Rating actions',
  description: 'Every NotchX upgrade, downgrade and initial rating, newest first.',
  alternates: { types: { 'application/atom+xml': FEED_URL } },
};

const KIND_LABELS = {
  initial: 'Initial rating',
  upgrade: '▲ Upgrade',
  downgrade: '▼ Downgrade',
} as const;
const KIND_CLASSES = {
  initial: 'text-white/65',
  upgrade: 'text-emerald-300',
  downgrade: 'text-red-300',
} as const;

const COLUMNS: readonly Column[] = [
  { label: 'Time', sortable: true },
  { label: 'Token', sortable: true },
  { label: 'Action', sortable: true },
  { label: 'Grade', sortable: true },
];
const KINDS: readonly Facet[] = [
  { id: 'initial', label: 'Initial' },
  { id: 'upgrade', label: 'Upgrades' },
  { id: 'downgrade', label: 'Downgrades' },
];

export default async function ActionsPage() {
  const data = await getActions(100);
  const actions = data?.actions ?? [];

  return (
    <div className="page space-y-8 pt-8">
      <PageIntro
        title="Rating actions"
        aside={
          <a href={FEED_URL} className="pill transition hover:bg-white/[0.12]">
            <span className="text-white/65">Follow</span> Atom feed ↗
          </a>
        }
      >
        <p>
          A grade changes only when a new run says so. Every upgrade, downgrade and initial rating
          below comes from a run committed on Solana.
        </p>
      </PageIntro>
      {actions.length === 0 ? (
        <p className="text-white/65">No rating actions yet.</p>
      ) : (
        <DataTable
          caption="Rating actions, newest first"
          className="min-w-[44rem]"
          columns={COLUMNS}
          facets={KINDS}
          facetLabel="Action"
          searchPlaceholder="Filter tokens"
          empty="No rating action matches this filter."
          rows={actions.map((action) => ({
            key: `${String(action.runId)}-${action.address}`,
            className: 'relative',
            search: `${action.symbol} ${action.name} ${action.address}`,
            facet: action.kind,
            sort: [Date.parse(action.asOf), action.symbol, action.kind, gradeRank(action.grade)],
            cells: (
              <>
                <td className="text-white/65">{formatDateTime(action.asOf)}</td>
                <th scope="row">
                  <Link
                    href={`/token/${action.address}`}
                    className="flex items-center gap-3 after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-white"
                  >
                    <TokenLogo src={action.imageUrl} symbol={action.symbol} size="md" />
                    <span className="block max-w-64 truncate">
                      <span className="font-medium">{action.symbol}</span>
                      <span className="ml-1.5 text-white/55">{action.name}</span>
                    </span>
                  </Link>
                </th>
                <td className={KIND_CLASSES[action.kind]}>{KIND_LABELS[action.kind]}</td>
                <td>
                  <span className="flex items-center gap-2">
                    {action.previousGrade !== null && (
                      <>
                        <GradeBadge grade={action.previousGrade} />
                        <span aria-hidden="true" className="text-white/35">
                          →
                        </span>
                        <span className="sr-only">to</span>
                      </>
                    )}
                    <GradeBadge grade={action.grade} />
                  </span>
                </td>
              </>
            ),
          }))}
        />
      )}
    </div>
  );
}
