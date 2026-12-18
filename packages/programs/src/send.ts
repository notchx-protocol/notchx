/** Signing and sending NotchX transactions from Node: the engine and the league agent. */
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

import type { Instruction, KeyPairSigner } from '@solana/kit';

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
export async function signerFromSecret(
  secret: string,
  /** What the secret is called in errors, such as the variable it came from. */
  name = 'The secret',
): Promise<KeyPairSigner> {
  try {
    return await parseSecret(secret.trim());
  } catch {
    // Parser errors can quote their input, so the original error is dropped on purpose.
    throw new Error(
      `${name} is not a valid Solana secret key (JSON array, base58 or 0x hex seed).`,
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

/**
 * Public RPC nodes rate-limit by IP; these waits ride out a burst. They end well inside the
 * minute or so a blockhash lives, so the last attempt can still send.
 */
const RETRY_DELAYS_MS = [2000, 5000, 10_000, 20_000];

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

/** Each cluster's genesis hash: what an RPC must answer before anything is signed for it. */
export const GENESIS = {
  devnet: 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',
  testnet: '4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY',
  'mainnet-beta': '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
} as const;

/**
 * `send`, once `rpcUrl` has shown it serves `cluster`: a wrong URL never gets a signature. The
 * check runs on the first send and again after it fails, so an RPC outage only delays it.
 */
export function onCluster(send: Sender, rpcUrl: string, cluster: keyof typeof GENESIS): Sender {
  async function check() {
    const genesis = await createSolanaRpc(rpcUrl).getGenesisHash().send();
    if (genesis !== GENESIS[cluster]) {
      throw new Error(`SOLANA_RPC_URL does not serve ${cluster}; nothing was signed.`);
    }
  }
  let checked: Promise<void> | undefined;
  return async (instructions) => {
    checked ??= check();
    try {
      await checked;
    } catch (error) {
      checked = undefined;
      throw error;
    }
    return send(instructions);
  };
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
