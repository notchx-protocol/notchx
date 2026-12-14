import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AgentAvatar } from '@/components/agent-avatar';
import { DataTable } from '@/components/data-table';
import { GradeBadge } from '@/components/grade-badge';
import { PageIntro } from '@/components/page-intro';
import { PercentChange } from '@/components/percent-change';
import { TokenLogo } from '@/components/token-logo';
import { env } from '@/env';
import { loadReceipts, priceReceipts } from '@/features/receipts/load';
import { callerRecord } from '@/features/receipts/track-record';
import { agentName, playStyle } from '@/lib/agent-name';
import { SOLANA_ADDRESS } from '@/lib/api';
import { formatDateTime, formatPercent, formatShare, shortAddress } from '@/lib/format';
import { gradeRank } from '@/lib/grades';

import type { Column } from '@/components/data-table';
import type { Metadata } from 'next';

interface Properties {
  readonly params: Promise<{ wallet: string }>;
}

export async function generateMetadata({ params }: Properties): Promise<Metadata> {
  const { wallet } = await params;
  return {
    title: `${agentName(wallet)} (${shortAddress(wallet)})`,
    description: `Every token ${wallet} called on NotchX, with its grade at the time and what it did next.`,
  };
}

const COLUMNS: readonly Column[] = [
  { label: 'Token', sortable: true },
  { label: 'Called', sortable: true },
  { label: 'Grade then → now', sortable: true },
  { label: 'Change since', sortable: true, align: 'right' },
];

export default async function CallerPage({ params }: Properties) {
  const { wallet } = await params;
  if (!SOLANA_ADDRESS.test(wallet)) {
    notFound();
  }
  const loaded = await loadReceipts({ caller: wallet });
  const receipts = await priceReceipts(loaded ?? []);
  const record = receipts.length === 0 ? undefined : callerRecord(wallet, receipts);
  const pageUrl = new URL(`/callers/${wallet}`, env.SITE_URL).href;
  const shareText =
    record === undefined
      ? 'My token calls are on Solana with NotchX: no edits, no deletes.'
      : `My ${String(record.calls)} token calls are on Solana with NotchX, ${formatPercent(record.average ?? null)} on average. No edits, no deletes.`;

  return (
    <div className="page space-y-8 pt-8">
      <PageIntro
        title={
          <span className="inline-flex items-center gap-4">
            <AgentAvatar address={wallet} size="lg" />
            {agentName(wallet)}
          </span>
        }
        aside={
          <ul className="flex flex-wrap gap-2">
            <li className="pill">
              <span className="text-white/65">Calls</span> {record?.calls ?? 0}
            </li>
            <li className="pill">
              <span className="text-white/65">Up</span> {formatShare(record?.hitRate ?? null)}
            </li>
            <li className="pill">
              <span className="text-white/65">Average change</span>
              <PercentChange value={record?.average ?? null} />
            </li>
            <li>
              <a
                href={`https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(pageUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="pill transition hover:bg-white/[0.12]"
              >
                Share on X ↗
              </a>
            </li>
          </ul>
        }
      >
        <p>
          {record !== undefined && (
            <span className="pill mr-2 align-middle">{playStyle(record.typicalGrade)}</span>
          )}
          <span className="font-mono text-white/80">{shortAddress(wallet)}</span>. Every token this
          wallet called, stamped on Solana with its NotchX grade at the time.{' '}
          <a
            href={`https://explorer.solana.com/address/${wallet}?cluster=devnet`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent"
          >
            Wallet on the explorer ↗
          </a>
        </p>
      </PageIntro>
      {loaded === undefined ? (
        <p className="text-white/65">Solana could not be read right now. Try again shortly.</p>
      ) : (
        <DataTable
          caption="Receipts, newest first"
          className="min-w-[40rem]"
          columns={COLUMNS}
          searchPlaceholder="Filter tokens"
          empty="No receipts from this wallet yet."
          rows={receipts.map((receipt) => {
            const symbol = receipt.token?.symbol ?? shortAddress(receipt.mint);
            return {
              key: receipt.address,
              className: 'relative',
              search: `${symbol} ${receipt.token?.name ?? ''} ${receipt.mint}`,
              sort: [
                symbol,
                receipt.postedAt,
                gradeRank(receipt.grade),
                receipt.change ?? -Infinity,
              ],
              cells: (
                <>
                  <th scope="row">
                    <Link
                      href={`/token/${receipt.mint}`}
                      className="flex items-center gap-3 after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-white"
                    >
                      <TokenLogo
                        src={receipt.token?.metadata?.imageUrl ?? null}
                        symbol={symbol}
                        size="md"
                      />
                      <span className="block max-w-64 truncate">
                        <span className="font-medium">{symbol}</span>
                        <span className="ml-1.5 text-white/55">{receipt.token?.name}</span>
                      </span>
                    </Link>
                  </th>
                  <td className="text-white/65">
                    {formatDateTime(new Date(receipt.postedAt * 1000).toISOString())}
                  </td>
                  <td>
                    <span className="flex items-center gap-2">
                      <GradeBadge grade={receipt.grade} />
                      {receipt.token !== undefined && (
                        <>
                          <span aria-hidden="true" className="text-white/35">
                            →
                          </span>
                          <span className="sr-only">now</span>
                          {receipt.isRatedNow ? (
                            <GradeBadge grade={receipt.token.grade} />
                          ) : (
                            <span className="text-xs text-white/55">not rated</span>
                          )}
                        </>
                      )}
                    </span>
                  </td>
                  <td className="text-right">
                    {receipt.change === undefined ? (
                      <span className="text-xs text-white/50">Next run</span>
                    ) : (
                      <PercentChange value={receipt.change} />
                    )}
                  </td>
                </>
              ),
            };
          })}
        />
      )}
    </div>
  );
}
