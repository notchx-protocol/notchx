import { notFound } from 'next/navigation';

import { DetailLayout, DetailTitle } from '@/components/detail-layout';
import { env } from '@/env';
import { VerifyRun } from '@/features/verify/verify-run';
import { getRun } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

import type { Metadata } from 'next';

interface Properties {
  readonly params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Properties): Promise<Metadata> {
  const { id } = await params;
  return {
    title: `Run ${id} proof`,
    description: `Verify NotchX run ${id} against its Solana commitment.`,
  };
}

export default async function RunPage({ params }: Properties) {
  const { id: idParameter } = await params;
  const id = Number(idParameter);
  const data = Number.isSafeInteger(id) && id > 0 ? await getRun(id) : undefined;
  if (data === undefined) {
    notFound();
  }
  const { run } = data;
  const payloadUrl = new URL(run.payloadPath, env.NOTCHX_PUBLIC_API_URL).href;

  const stats = [
    ['Tokens rated', String(run.tokenCount)],
    ['Rated at', formatDateTime(run.asOf)],
    ['Methodology', run.methodology],
  ] as const;

  return (
    <DetailLayout
      aside={
        run.commitment === null ? (
          <p className="surface-inset p-5 text-[13px] text-white/65">
            This run is not committed on Solana yet, so there is nothing to verify.
          </p>
        ) : (
          <VerifyRun
            runId={run.id}
            payloadUrl={payloadUrl}
            rpcUrl={env.SOLANA_RPC_URL}
            signature={run.commitment.signature}
          />
        )
      }
    >
      <DetailTitle lead={`Run ${String(run.id)}`} rest="proof" />
      <p className="mt-5 max-w-2xl text-[13px] leading-5 text-white/65">
        Every run’s ratings are written as canonical JSON and their SHA-256 is sent to Solana in a
        memo transaction. Hash the payload yourself and compare it with the memo.
      </p>

      <dl className="mt-12 grid grid-cols-1 gap-x-14 gap-y-8 sm:grid-cols-[auto_auto_auto] sm:justify-start">
        {stats.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[13px] text-white/65">{label}</dt>
            <dd className="display mt-3 truncate text-[1.75rem] leading-9 font-normal tabular-nums">
              {value}
            </dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="proof-heading" className="mt-16">
        <h2 id="proof-heading" className="display text-2xl font-normal">
          Proof
        </h2>
        <dl className="mt-6 divide-y divide-white/[0.06] surface-inset px-5 text-[13px]">
          <div className="grid gap-1 py-4">
            <dt className="text-xs text-white/65">Payload SHA-256</dt>
            <dd className="font-mono break-all">{run.payloadSha256}</dd>
          </div>
          <div className="grid gap-1 py-4">
            <dt className="text-xs text-white/65">Payload</dt>
            <dd>
              <a
                href={payloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all text-white/80 underline-offset-4 hover:underline"
              >
                {payloadUrl}
              </a>
            </dd>
          </div>
          <div className="grid gap-1 py-4">
            <dt className="text-xs text-white/65">Solana commitment</dt>
            <dd>
              {run.commitment === null ? (
                'Not committed yet'
              ) : (
                <a
                  href={run.commitment.explorerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono break-all text-accent underline-offset-4 hover:underline"
                >
                  {run.commitment.signature} ({run.commitment.cluster}) ↗
                </a>
              )}
            </dd>
          </div>
        </dl>
      </section>
    </DetailLayout>
  );
}
