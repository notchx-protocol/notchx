import Link from 'next/link';

import { GradeBadge } from '@/components/grade-badge';
import { TokenLogo } from '@/components/token-logo';
import { env } from '@/env';
import { getActions } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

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
  initial: 'text-zinc-400',
  upgrade: 'text-emerald-300',
  downgrade: 'text-red-300',
} as const;

export default async function ActionsPage() {
  const data = await getActions(100);
  const actions = data?.actions ?? [];

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">Rating actions</h1>
      <p className="max-w-2xl text-zinc-400">
        A grade changes only when a new run says so. Each action below comes from a run committed on
        Solana. Follow them in a feed reader with the{' '}
        <a href={FEED_URL} className="text-zinc-200 underline-offset-4 hover:underline">
          Atom feed
        </a>
        .
      </p>
      {actions.length === 0 ? (
        <p className="text-zinc-400">No rating actions yet.</p>
      ) : (
        <ol className="divide-y divide-white/5 rounded-2xl border border-white/10">
          {actions.map((action) => (
            <li
              key={`${String(action.runId)}-${action.address}`}
              className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 text-sm"
            >
              <span className="w-44 text-zinc-500">{formatDateTime(action.asOf)}</span>
              <Link
                href={`/token/${action.address}`}
                className="flex w-52 items-center gap-2.5 font-semibold hover:underline"
              >
                <TokenLogo src={action.imageUrl} symbol={action.symbol} />
                <span className="truncate">
                  {action.symbol} <span className="font-normal text-zinc-500">{action.name}</span>
                </span>
              </Link>
              <span className={`w-32 ${KIND_CLASSES[action.kind]}`}>
                {KIND_LABELS[action.kind]}
              </span>
              <span className="flex items-center gap-2">
                {action.previousGrade !== null && (
                  <>
                    <GradeBadge grade={action.previousGrade} />
                    <span aria-hidden="true" className="text-zinc-600">
                      →
                    </span>
                    <span className="sr-only">to</span>
                  </>
                )}
                <GradeBadge grade={action.grade} />
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
