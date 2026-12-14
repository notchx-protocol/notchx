'use client';

import './wallet-modal.css';

import { address } from '@solana/kit';
import { ConnectionProvider, useWallet, WalletProvider } from '@solana/wallet-adapter-react';
import { useWalletModal, WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Row } from '@/components/detail-layout';
import { GradeBadge } from '@/components/grade-badge';
import { shortAddress } from '@/lib/format';
import type { Grade } from '@notchx/grading';
import {
  attestationAddress,
  postInstruction,
  receiptAddress,
  receiptErrorMessage,
} from '@notchx/programs';

import { signAndSend } from './wallet.ts';

import type { Address } from '@solana/kit';
import type { VersionedTransaction } from '@solana/web3.js';
import type { ComponentProps } from 'react';

const FAUCET_URL = 'https://faucet.solana.com';
const PRIMARY =
  'inline-flex h-11 w-full items-center justify-center rounded-lg bg-accent px-5 text-[15px] text-white transition hover:bg-accent/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60';

interface Notice {
  readonly isError: boolean;
  readonly text: string;
  readonly signature?: string;
}

function describeError(error: unknown): string {
  const text = (error instanceof Error && error.message) || 'Something went wrong.';
  const fallback = /reject|cancel|denied/i.test(text) ? 'Cancelled in the wallet.' : text;
  return receiptErrorMessage(error) ?? fallback;
}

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

/** Wallets come from Wallet Standard (Phantom, Solflare, Backpack…): no adapters to bundle. */
const NO_ADAPTERS: ComponentProps<typeof WalletProvider>['wallets'] = [];

/**
 * The side panel: post a receipt, a permanent public call on this token, stamped on Solana
 * with its grade right now. Wallets connect through the Solana Wallet Adapter.
 */
export function ReceiptPanel(
  properties: Omit<ComponentProps<typeof Panel>, 'notice' | 'onNotice'>,
) {
  // Held here so a failed or cancelled wallet connection shows in the panel like a failed post.
  const [notice, setNotice] = useState<Notice>();
  return (
    <ConnectionProvider endpoint={properties.rpcUrl}>
      <WalletProvider
        wallets={NO_ADAPTERS}
        autoConnect
        onError={(error) => {
          setNotice({ isError: true, text: describeError(error) });
        }}
      >
        <WalletModalProvider>
          <Panel {...properties} notice={notice} onNotice={setNotice} />
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

function Panel({
  mint,
  symbol,
  grade,
  rpcUrl,
  isAttested,
  callers,
  notice,
  onNotice: setNotice,
}: {
  readonly mint: string;
  readonly symbol: string;
  readonly grade: Grade;
  readonly rpcUrl: string;
  readonly isAttested: boolean;
  /** Wallets that already hold a receipt for this token. */
  readonly callers: readonly string[] | undefined;
  readonly notice: Notice | undefined;
  readonly onNotice: (notice: Notice | undefined) => void;
}) {
  const router = useRouter();
  const walletState = useWallet();
  const { publicKey, wallet } = walletState;
  const { setVisible } = useWalletModal();
  const [isBusy, setIsBusy] = useState(false);
  /** Wallets that posted here, before the server's list catches up. */
  const [postedBy, setPostedBy] = useState<readonly string[]>([]);
  const caller = publicKey?.toBase58();
  const hasPosted = caller !== undefined && [...(callers ?? []), ...postedBy].includes(caller);
  const shareText = `I called $${symbol} at NotchX grade ${grade}. The receipt is on Solana: no edits, no deletes.`;

  async function sign(transaction: VersionedTransaction): Promise<VersionedTransaction> {
    const signed = await walletState.signTransaction?.(transaction);
    if (signed === undefined) {
      throw new Error(`${wallet?.adapter.name ?? 'This wallet'} cannot sign transactions.`);
    }
    return signed;
  }

  async function post(owner: Address) {
    setIsBusy(true);
    setNotice(undefined);
    try {
      const instruction = postInstruction({
        caller: owner,
        attestation: await attestationAddress(address(mint)),
        receipt: await receiptAddress(address(mint), owner),
        mint: address(mint),
      });
      const signature = await signAndSend(sign, owner, rpcUrl, [instruction]);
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
          setVisible(true);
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
          This wallet’s receipt on {symbol} is on Solana for good.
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
          void post(address(caller));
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
          <Row label={`Receipts on ${symbol}`}>{callers?.length ?? '—'}</Row>
          <Row label="Change counts from">An hourly price 5+ min later</Row>
          <Row label="Cost">≈0.0015 devnet SOL rent</Row>
        </dl>
      </div>

      {action}

      <div className="text-xs text-white/65">
        <div aria-live="polite">
          {notice !== undefined && (
            <p
              className={`mb-2 text-[13px] ${notice.isError ? 'text-red-300' : 'text-emerald-300'}`}
            >
              {notice.text}{' '}
              {notice.signature !== undefined && (
                <a
                  href={`https://explorer.solana.com/tx/${notice.signature}?cluster=devnet`}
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
        <p className="flex flex-wrap justify-between gap-x-4 gap-y-1">
          <span>
            {caller === undefined
              ? 'One receipt per wallet and token · devnet'
              : `${wallet?.adapter.name ?? 'Wallet'} · ${shortAddress(caller)}`}
          </span>
          <span className="flex gap-3">
            <a href={FAUCET_URL} target="_blank" rel="noopener noreferrer" className="text-accent">
              Get devnet SOL ↗
            </a>
            {caller !== undefined && (
              <button
                type="button"
                onClick={() => {
                  void walletState.disconnect();
                }}
                className="hover:text-white"
              >
                Disconnect
              </button>
            )}
          </span>
        </p>
      </div>
    </section>
  );
}
