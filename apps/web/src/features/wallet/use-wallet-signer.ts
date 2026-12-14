'use client';

import { address } from '@solana/kit';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';

import { signAndSend } from './send.ts';
import { useConnectionError } from './wallet-providers.tsx';

import type { ExplainError } from './send.ts';
import type { Address, Instruction, Signature } from '@solana/kit';
import type { VersionedTransaction } from '@solana/web3.js';

/** The connected wallet, if any, and a way to sign and send through it. */
export function useWalletSigner() {
  const walletState = useWallet();
  const { setVisible } = useWalletModal();
  const connection = useConnectionError();
  const { publicKey, wallet } = walletState;

  async function sign(transaction: VersionedTransaction): Promise<VersionedTransaction> {
    const signed = await walletState.signTransaction?.(transaction);
    if (signed === undefined) {
      throw new Error(`${wallet?.adapter.name ?? 'This wallet'} cannot sign transactions.`);
    }
    return signed;
  }

  const owner: Address | undefined = publicKey === null ? undefined : address(publicKey.toBase58());
  return {
    owner,
    walletName: wallet?.adapter.name,
    /** The last failed or cancelled connection, until the next attempt. */
    connectionError: connection.error,
    connect: () => {
      connection.clear();
      setVisible(true);
    },
    disconnect: () => walletState.disconnect(),
    /** Has the wallet sign `instructions` as one transaction and sends it to `rpcUrl`. */
    send: (
      payer: Address,
      rpcUrl: string,
      instructions: readonly Instruction[],
      explain: ExplainError,
    ): Promise<Signature> => signAndSend(sign, payer, rpcUrl, instructions, explain),
  };
}

/** A message for a failed wallet action: the program's own, a cancel, or the error's. */
export function describeWalletError(error: unknown, explain: ExplainError): string {
  const text = (error instanceof Error && error.message) || 'Something went wrong.';
  const fallback = /reject|cancel|denied/i.test(text) ? 'Cancelled in the wallet.' : text;
  return explain(error) ?? fallback;
}
