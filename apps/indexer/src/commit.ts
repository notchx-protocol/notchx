import { setTimeout as sleep } from 'node:timers/promises';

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
  isSolanaError,
  pipe,
  sendAndConfirmTransactionFactory,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR,
  SOLANA_ERROR__RPC_SUBSCRIPTIONS__CHANNEL_FAILED_TO_CONNECT,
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

/** Public RPC nodes rate-limit by IP; these waits ride out a burst. */
const RETRY_DELAYS_MS = [2000, 5000, 10_000];

function isRateLimited(error: unknown): boolean {
  return (
    (isSolanaError(error, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR) &&
      error.context.statusCode === 429) ||
    isSolanaError(error, SOLANA_ERROR__RPC_SUBSCRIPTIONS__CHANNEL_FAILED_TO_CONNECT)
  );
}

/** Runs `task`, waiting and trying again while the RPC node rate-limits. Other errors throw. */
export async function retryRateLimited<T>(
  task: (attempt: number) => Promise<T>,
  delaysMs: readonly number[] = RETRY_DELAYS_MS,
  attempt = 0,
): Promise<T> {
  try {
    return await task(attempt);
  } catch (error) {
    const delay = delaysMs[attempt];
    if (delay === undefined || !isRateLimited(error)) {
      throw error;
    }
    await sleep(delay);
    return retryRateLimited(task, delaysMs, attempt + 1);
  }
}

export function createSender(options: SolanaConnection): Sender {
  const rpc = createSolanaRpc(options.rpcUrl);
  const rpcSubscriptions = createSolanaRpcSubscriptions(options.wsUrl);
  const sendAndConfirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions });

  /** Whether an earlier attempt already landed; it throws if that transaction failed. */
  async function hasLanded(signature: ReturnType<typeof getSignatureFromTransaction>) {
    const { value: statuses } = await rpc.getSignatureStatuses([signature]).send();
    const [status] = statuses;
    if (status === null || status === undefined || status.confirmationStatus === 'processed') {
      return false;
    }
    if (status.err !== null) {
      throw new Error(`Transaction ${signature} failed on-chain.`);
    }
    return true;
  }

  return async (instructions) => {
    const { value: latestBlockhash } = await retryRateLimited(() =>
      rpc.getLatestBlockhash().send(),
    );
    const message = pipe(
      createTransactionMessage({ version: 0 }),
      (draft) => setTransactionMessageFeePayerSigner(options.signer, draft),
      (draft) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, draft),
      (draft) => appendTransactionMessageInstructions(instructions, draft),
    );
    const transaction = await signTransactionMessageWithSigners(message);
    assertIsSendableTransaction(transaction);
    assertIsTransactionWithBlockhashLifetime(transaction);
    const signature = getSignatureFromTransaction(transaction);
    // Retries resend the same signed transaction, so it can land at most once.
    await retryRateLimited(async (attempt) => {
      if (attempt > 0 && (await hasLanded(signature))) {
        return;
      }
      await sendAndConfirm(transaction, { commitment: 'confirmed' });
    });
    return signature;
  };
}

export function createMemoCommitter(send: Sender): Committer {
  return (memo) => send([getAddMemoInstruction({ memo })]);
}
