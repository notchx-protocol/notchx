import {
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  getTransactionDecoder,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from '@solana/kit';
import { SolanaSignTransaction } from '@solana/wallet-standard-features';
import { getWallets } from '@wallet-standard/app';
import { StandardConnect } from '@wallet-standard/features';
import { useSyncExternalStore } from 'react';

import { receiptErrorMessage } from './program.ts';

import type { Instruction, Signature } from '@solana/kit';
import type { SolanaSignTransactionFeature } from '@solana/wallet-standard-features';
import type { StandardConnectFeature } from '@wallet-standard/features';

type Wallet = ReturnType<ReturnType<typeof getWallets>['get']>[number];
export type WalletAccount = Wallet['accounts'][number];
/** A Wallet Standard wallet that can connect and sign Solana transactions. */
export type SigningWallet = Wallet & {
  readonly features: StandardConnectFeature & SolanaSignTransactionFeature;
};

export interface Connection {
  readonly wallet: SigningWallet;
  readonly account: WalletAccount;
}

function canSign(wallet: Wallet): wallet is SigningWallet {
  const { features } = wallet;
  return features[StandardConnect] !== undefined && features[SolanaSignTransaction] !== undefined;
}

const NONE: readonly SigningWallet[] = [];
/** The latest list, so React gets the same array until a wallet registers or leaves. */
const store = { installed: NONE };

function subscribe(onChange: () => void): () => void {
  const wallets = getWallets();
  const update = () => {
    store.installed = wallets.get().filter(canSign);
    onChange();
  };
  update();
  const stopRegister = wallets.on('register', update);
  const stopUnregister = wallets.on('unregister', update);
  return () => {
    stopRegister();
    stopUnregister();
  };
}

/** Installed wallets that can sign, kept current as extensions register. */
export function useSigningWallets(): readonly SigningWallet[] {
  return useSyncExternalStore(
    subscribe,
    () => store.installed,
    () => NONE,
  );
}

export async function connect(wallet: SigningWallet): Promise<Connection> {
  const { accounts } = await wallet.features[StandardConnect].connect();
  const [account] = accounts;
  if (account === undefined) {
    throw new Error(`${wallet.name} shared no account.`);
  }
  return { wallet, account };
}

const CONFIRMATION_ATTEMPTS = 30;
const CONFIRMATION_INTERVAL_MS = 1000;

type Rpc = ReturnType<typeof createSolanaRpc>;

async function waitForConfirmation(rpc: Rpc, signature: Signature, attemptsLeft: number) {
  if (attemptsLeft === 0) {
    throw new Error('Not confirmed after 30 seconds. Check the transaction on the explorer.');
  }
  await new Promise((resolve) => {
    setTimeout(resolve, CONFIRMATION_INTERVAL_MS);
  });
  const { value } = await rpc.getSignatureStatuses([signature]).send();
  const [status] = value;
  if (status?.err !== null && status?.err !== undefined) {
    throw new Error(receiptErrorMessage(status.err) ?? 'The transaction failed on Solana.');
  }
  if (status?.confirmationStatus !== 'confirmed' && status?.confirmationStatus !== 'finalized') {
    await waitForConfirmation(rpc, signature, attemptsLeft - 1);
  }
}

/**
 * Has the wallet sign one transaction, then sends it through `rpcUrl` and waits until it is
 * confirmed. Sending it ourselves keeps it on that cluster, whatever network the wallet shows.
 */
export async function signAndSend(
  { wallet, account }: Connection,
  rpcUrl: string,
  instructions: readonly Instruction[],
): Promise<Signature> {
  const rpc = createSolanaRpc(rpcUrl);
  const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (draft) => setTransactionMessageFeePayer(address(account.address), draft),
    (draft) => setTransactionMessageLifetimeUsingBlockhash(blockhash, draft),
    (draft) => appendTransactionMessageInstructions(instructions, draft),
  );
  const unsigned = getTransactionEncoder().encode(compileTransaction(message));
  const [output] = await wallet.features[SolanaSignTransaction].signTransaction({
    account,
    transaction: Uint8Array.from(unsigned),
    chain: 'solana:devnet',
  });
  if (output === undefined) {
    throw new Error(`${wallet.name} returned no signed transaction.`);
  }
  const signed = getTransactionDecoder().decode(output.signedTransaction);
  const signature = getSignatureFromTransaction(signed);
  await rpc
    .sendTransaction(getBase64EncodedWireTransaction(signed), {
      encoding: 'base64',
      preflightCommitment: 'confirmed',
    })
    .send();
  await waitForConfirmation(rpc, signature, CONFIRMATION_ATTEMPTS);
  return signature;
}
