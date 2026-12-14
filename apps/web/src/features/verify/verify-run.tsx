'use client';

import { useState } from 'react';

import { COMMIT_AUTHORITY, verifyRun } from './verify.ts';

import type { Verification, VerificationInput } from './verify.ts';

function Check({ isPassed, label }: { readonly isPassed: boolean; readonly label: string }) {
  return (
    <li className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className={`mt-0.5 font-mono text-sm ${isPassed ? 'text-emerald-400' : 'text-red-400'}`}
      >
        {isPassed ? '✓' : '✗'}
      </span>
      <span>
        <span className="sr-only">{isPassed ? 'Passed: ' : 'Failed: '}</span>
        {label}
      </span>
    </li>
  );
}

export function VerifyRun(properties: VerificationInput) {
  type State =
    | { readonly status: 'idle' | 'running' }
    | { readonly status: 'done'; readonly result: Verification }
    | { readonly status: 'failed'; readonly message: string };
  const [state, setState] = useState<State>({ status: 'idle' });

  async function run(): Promise<void> {
    setState({ status: 'running' });
    try {
      setState({ status: 'done', result: await verifyRun(properties) });
    } catch (error) {
      setState({
        status: 'failed',
        message: error instanceof Error ? error.message : 'Verification failed.',
      });
    }
  }

  return (
    <section aria-labelledby="verify-heading" className="surface-inset p-5">
      <h2 id="verify-heading" className="text-[13px] text-white/65">
        Verify it yourself
      </h2>
      <p className="mt-3 text-[13px] leading-5 text-white/80">
        Your browser downloads the run payload, hashes it with SHA-256, reads the memo straight from
        Solana and compares the two. It does not trust the NotchX API, only the NotchX signing key,
        which is fixed in this page&apos;s code.
      </p>
      <button
        type="button"
        onClick={() => {
          void run();
        }}
        disabled={state.status === 'running'}
        className="mt-5 inline-flex h-11 w-full items-center justify-center rounded-lg bg-accent px-5 text-[15px] text-canvas transition hover:bg-accent/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60"
      >
        {state.status === 'running' ? 'Verifying…' : 'Verify in your browser'}
      </button>

      <div aria-live="polite" className="mt-5 text-[13px]">
        {state.status === 'failed' && <p className="text-red-300">{state.message}</p>}
        {state.status === 'done' && (
          <div className="space-y-4">
            <p
              className={`text-base font-semibold ${state.result.isVerified ? 'text-emerald-300' : 'text-red-300'}`}
            >
              {state.result.isVerified
                ? 'Verified: the published ratings are exactly what was committed on Solana.'
                : 'Not verified: the payload and the on-chain commitment do not match.'}
            </p>
            <ul className="space-y-2 text-white/80">
              <Check
                isPassed={state.result.isTransactionSuccessful}
                label="The commitment transaction exists and succeeded"
              />
              <Check
                isPassed={state.result.isSignedByNotchX}
                label={`It is signed by the NotchX wallet ${COMMIT_AUTHORITY.slice(0, 4)}…${COMMIT_AUTHORITY.slice(-4)}`}
              />
              <Check
                isPassed={state.result.isTimely}
                label="It landed on Solana within an hour of the run"
              />
              <Check
                isPassed={state.result.claim?.runId === properties.runId}
                label={`Its memo names run ${String(properties.runId)}`}
              />
              <Check
                isPassed={state.result.claim?.sha256 === state.result.computedSha256}
                label="The memo's hash equals the SHA-256 of the payload"
              />
            </ul>
            <dl className="grid gap-3 font-mono text-xs break-all text-white/65">
              <div>
                <dt className="text-white/50">SHA-256 computed in your browser</dt>
                <dd>{state.result.computedSha256}</dd>
              </div>
              <div>
                <dt className="text-white/50">Landed on Solana at</dt>
                <dd>{state.result.committedAt ?? 'Unknown'}</dd>
              </div>
              <div>
                <dt className="text-white/50">Memo on Solana</dt>
                <dd>{state.result.memo ?? 'No NotchX memo found'}</dd>
              </div>
            </dl>
          </div>
        )}
      </div>
    </section>
  );
}
