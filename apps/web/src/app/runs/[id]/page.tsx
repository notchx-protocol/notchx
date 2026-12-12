import Link from 'next/link';
import { notFound } from 'next/navigation';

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

  return (
    <div className="max-w-3xl space-y-8">
      <Link href="/" className="text-sm text-zinc-400 hover:text-white">
        ← All ratings
      </Link>
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Run {run.id}</h1>
        <p className="text-zinc-400">
          {run.tokenCount} tokens rated as of {formatDateTime(run.asOf)}, methodology{' '}
          <span className="font-mono">{run.methodology}</span>.
        </p>
      </header>

      <dl className="grid gap-4 rounded-2xl border border-white/10 p-6 text-sm">
        <div>
          <dt className="text-xs text-zinc-500">Payload SHA-256</dt>
          <dd className="font-mono break-all">{run.payloadSha256}</dd>
        </div>
        <div>
          <dt className="text-xs text-zinc-500">Payload</dt>
          <dd>
            <a
              href={payloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all text-zinc-300 underline-offset-4 hover:underline"
            >
              {payloadUrl}
            </a>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-zinc-500">Solana commitment</dt>
          <dd>
            {run.commitment === null ? (
              'Not committed yet'
            ) : (
              <a
                href={run.commitment.explorerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono break-all text-emerald-300 underline-offset-4 hover:underline"
              >
                {run.commitment.signature} ({run.commitment.cluster}) ↗
              </a>
            )}
          </dd>
        </div>
      </dl>

      {run.commitment !== null && (
        <VerifyRun
          runId={run.id}
          payloadUrl={payloadUrl}
          rpcUrl={env.SOLANA_RPC_URL}
          signature={run.commitment.signature}
        />
      )}
    </div>
  );
}
