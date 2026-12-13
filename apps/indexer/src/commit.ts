import {
  appendTransactionMessageInstructions,
  assertIsSendableTransaction,
  assertIsTransactionWithBlockhashLifetime,
  createKeyPairSignerFromBytes,
  createKeyPairSignerFromPrivateKeyBytes,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  createTransactionMessage,
  getBase58Encoder,
  getSignatureFromTransaction,
  pipe,
  sendAndConfirmTransactionFactory,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from '@solana/kit';
import { getAddMemoInstruction } from '@solana-program/memo';

import type { Instruction, KeyPairSigner } from '@solana/kit';

/** Sends a memo transaction and resolves with its signature once confirmed. */
export type Committer = (memo: string) => Promise<string>;

const HEX_SEED = /^0x[\da-f]{64}$/i;

async function parseSecret(value: string): Promise<KeyPairSigner> {
  if (value.startsWith('[')) {
    return createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(value) as number[]));
  }
  if (HEX_SEED.test(value)) {
    const seed = Buffer.from(value.slice(2), 'hex');
    return createKeyPairSignerFromPrivateKeyBytes(seed);
  }
  const bytes = getBase58Encoder().encode(value);
  return bytes.length === 32
    ? createKeyPairSignerFromPrivateKeyBytes(Uint8Array.from(bytes))
    : createKeyPairSignerFromBytes(bytes);
}

/**
 * Accepts a solana-keygen JSON array, a base58 secret key (64 bytes) or seed (32 bytes),
 * or a 0x-prefixed 32-byte hex seed. Errors never echo the secret.
 */
export async function signerFromSecret(secret: string): Promise<KeyPairSigner> {
  try {
    return await parseSecret(secret.trim());
  } catch {
    // Parser errors can quote their input, so the original error is dropped on purpose.
    throw new Error(
      'WALLET_PK is not a valid Solana secret key (JSON array, base58 or 0x hex seed).',
    );
  }
}

/** The websocket endpoint that matches an RPC URL. */
export function websocketUrl(rpcUrl: string): string {
  return rpcUrl.replace(/^http/, 'ws');
}

export interface SolanaConnection {
  readonly rpcUrl: string;
  readonly wsUrl: string;
  readonly signer: KeyPairSigner;
}

/** Sends instructions in one transaction paid by the signer; resolves once confirmed. */
export type Sender = (instructions: readonly Instruction[]) => Promise<string>;

export function createSender(options: SolanaConnection): Sender {
  const rpc = createSolanaRpc(options.rpcUrl);
  const rpcSubscriptions = createSolanaRpcSubscriptions(options.wsUrl);
  const sendAndConfirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions });

  return async (instructions) => {
    const { value: latestBlockhash } = await rpc.getLatestBlockhash().send();
    const message = pipe(
      createTransactionMessage({ version: 0 }),
      (draft) => setTransactionMessageFeePayerSigner(options.signer, draft),
      (draft) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, draft),
      (draft) => appendTransactionMessageInstructions(instructions, draft),
    );
    const transaction = await signTransactionMessageWithSigners(message);
    assertIsSendableTransaction(transaction);
    assertIsTransactionWithBlockhashLifetime(transaction);
    await sendAndConfirm(transaction, { commitment: 'confirmed' });
    return getSignatureFromTransaction(transaction);
  };
}

export function createMemoCommitter(send: Sender): Committer {
  return (memo) => send([getAddMemoInstruction({ memo })]);
}
