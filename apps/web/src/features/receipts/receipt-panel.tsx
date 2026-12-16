'use client';

import { address } from '@solana/kit';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Row } from '@/components/detail-layout';
import { GradeBadge } from '@/components/grade-badge';
import { useNow } from '@/features/league/live';
import { describeWalletError, useWalletSigner } from '@/features/wallet/use-wallet-signer';
import type { Grade } from '@notchx/grading';
import {
  attestationAddress,
  postInstruction,
  receiptAddress,
  receiptDay,
  receiptErrorMessage,
} from '@notchx/programs';

import type { Address } from '@solana/kit';

const PRIMARY =
  'inline-flex h-11 w-full items-center justify-center rounded-lg bg-accent px-5 text-[15px] text-canvas transition hover:bg-accent/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60';

interface Notice {
  readonly isError: boolean;
  readonly text: string;
  readonly signature?: string;
}

const describeError = (error: unknown) => describeWalletError(error, receiptErrorMessage);

/** Where a wallet's receipts are, and a post on X that points there. */
function ShareLinks({ caller, text }: { readonly caller: string; readonly text: string }) {
  const page = new URL(`/callers/${caller}`, location.origin).href;
  const intent = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(page)}`;
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
      <Link href={`/callers/${caller}`} className="text-accent">
        Your receipts →
      </Link>
      <a href={intent} target="_blank" rel="noopener noreferrer" className="text-accent">
        Share on X ↗
      </a>
    </p>
  );
}

/**
 * The side panel: post a receipt, a permanent public call on this token, stamped on Solana
 * with its grade right now. Wallets connect through the Solana Wallet Adapter.
 */
export function ReceiptPanel({
  mint,
  symbol,
  grade,
  rpcUrl,
  isAttested,
  calls,
}: {
  readonly mint: string;
  readonly symbol: string;
  readonly grade: Grade;
  readonly rpcUrl: string;
  readonly isAttested: boolean;
  /** The receipts on this token: a wallet can call it once a UTC day. */
  readonly calls: readonly { readonly caller: string; readonly postedAt: number }[] | undefined;
}) {
  const router = useRouter();
  const signer = useWalletSigner();
  const [notice, setNotice] = useState<Notice>();
  const shown: Notice | undefined =
    notice ??
    (signer.connectionError === undefined
      ? undefined
      : { isError: true, text: describeError(signer.connectionError) });
  const [isBusy, setIsBusy] = useState(false);
  /** Wallets that posted here, before the server's list catches up. */
  const [postedBy, setPostedBy] = useState<readonly string[]>([]);
  const caller = signer.owner;
  const now = useNow();
  const calledToday = (calls ?? [])
    .filter(({ postedAt }) => now !== null && receiptDay(postedAt) === receiptDay(now))
    .map((call) => call.caller);
  const hasPosted = caller !== undefined && [...calledToday, ...postedBy].includes(caller);
  const shareText = `I called $${symbol} at NotchX grade ${grade}. The receipt is on Solana: no edits, no deletes.`;

  async function post(owner: Address) {
    setIsBusy(true);
    setNotice(undefined);
    try {
      const day = receiptDay(Math.floor(Date.now() / 1000));
      const instruction = postInstruction({
        caller: owner,
        attestation: await attestationAddress(address(mint)),
        receipt: await receiptAddress(address(mint), owner, day),
        mint: address(mint),
        day,
      });
      const signature = await signer.send(owner, rpcUrl, [instruction], receiptErrorMessage);
      setNotice({ isError: false, text: `Receipt posted at ${grade}.`, signature });
      setPostedBy((wallets) => [...wallets, owner]);
      router.refresh();
    } catch (error) {
      setNotice({ isError: true, text: describeError(error) });
    } finally {
      setIsBusy(false);
    }
  }

  let action;
  if (caller === undefined) {
    action = (
      <button
        type="button"
        onClick={() => {
          setNotice(undefined);
          signer.connect();
        }}
        className={PRIMARY}
      >
        Connect a wallet
      </button>
    );
  } else if (hasPosted) {
    action = (
      <div className="space-y-2 surface-inset p-5">
        <p className="text-[13px] text-white/80">
          This wallet called {symbol} today. The receipt is on Solana for good; you can call it
          again tomorrow (UTC).
        </p>
        <ShareLinks caller={caller} text={shareText} />
      </div>
    );
  } else {
    action = (
      <button
        type="button"
        disabled={isBusy || !isAttested}
        onClick={() => {
          void post(caller);
        }}
        className={PRIMARY}
      >
        {isBusy ? 'Waiting for Solana…' : `Call ${symbol} at ${grade}`}
      </button>
    );
  }

  return (
    <section aria-labelledby="receipt-heading" className="space-y-3">
      <div className="surface-inset p-5">
        <h2 id="receipt-heading" className="text-[13px] text-white/65">
          Post a receipt
        </h2>
        <p className="mt-3 flex items-center gap-3">
          <span className="display text-[1.75rem] leading-none">Call {symbol} at</span>
          <GradeBadge grade={grade} />
        </p>
        <p className="mt-3 text-[13px] leading-5 text-white/65">
          A public call on Solana, stamped with the token’s NotchX grade right now. The program has
          no way to edit or delete it, so a caller’s misses stay next to their hits.
        </p>
      </div>

      <div className="surface-inset px-5 py-2">
        <dl className="divide-y divide-white/[0.06]">
          <Row label="Grade on Solana">{isAttested ? grade : 'None live'}</Row>
          <Row label={`Receipts on ${symbol}`}>{calls?.length ?? '—'}</Row>
          <Row label="Change counts from">An hourly price 5+ min later</Row>
          <Row label="Cost">≈0.0015 devnet SOL rent</Row>
        </dl>
      </div>

      {action}

      <div className="text-xs text-white/65">
        <div aria-live="polite">
          {shown !== undefined && (
            <p
              className={`mb-2 text-[13px] ${shown.isError ? 'text-red-300' : 'text-emerald-300'}`}
            >
              {shown.text}{' '}
              {shown.signature !== undefined && (
                <a
                  href={`https://solscan.io/tx/${shown.signature}?cluster=devnet`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-accent"
                >
                  View transaction ↗
                </a>
              )}
            </p>
          )}
        </div>
        {!isAttested && (
          <p className="mb-2">
            No live NotchX grade on Solana for this token right now, so it takes no receipts.
          </p>
        )}
      </div>
    </section>
  );
}
