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
import { VersionedTransaction } from '@solana/web3.js';

import type { Instruction, Signature } from '@solana/kit';

/** A wallet adapter's signer: it takes and returns web3.js transactions. */
export type SignTransaction = (transaction: VersionedTransaction) => Promise<VersionedTransaction>;

const CONFIRMATION_ATTEMPTS = 30;
const CONFIRMATION_INTERVAL_MS = 1000;

type Rpc = ReturnType<typeof createSolanaRpc>;

/** A readable message for a program error, if the program's client knows it. */
export type ExplainError = (error: unknown) => string | undefined;

async function waitForConfirmation(
  rpc: Rpc,
  signature: Signature,
  attemptsLeft: number,
  explain: ExplainError,
) {
  if (attemptsLeft === 0) {
    throw new Error('Not confirmed after 30 seconds. Check the transaction on the explorer.');
  }
  await new Promise((resolve) => {
    setTimeout(resolve, CONFIRMATION_INTERVAL_MS);
  });
  const { value } = await rpc.getSignatureStatuses([signature]).send();
  const [status] = value;
  if (status?.err !== null && status?.err !== undefined) {
    throw new Error(explain(status.err) ?? 'The transaction failed on Solana.');
  }
  if (status?.confirmationStatus !== 'confirmed' && status?.confirmationStatus !== 'finalized') {
    await waitForConfirmation(rpc, signature, attemptsLeft - 1, explain);
  }
}

/**
 * Has the wallet sign one transaction paid by `payer`, then sends it through `rpcUrl` and
 * waits until it is confirmed. Sending it ourselves keeps it on that cluster, whatever
 * network the wallet shows.
 */
export async function signAndSend(
  sign: SignTransaction,
  payer: string,
  rpcUrl: string,
  instructions: readonly Instruction[],
  explain: ExplainError,
): Promise<Signature> {
  const rpc = createSolanaRpc(rpcUrl);
  const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (draft) => setTransactionMessageFeePayer(address(payer), draft),
    (draft) => setTransactionMessageLifetimeUsingBlockhash(blockhash, draft),
    (draft) => appendTransactionMessageInstructions(instructions, draft),
  );
  const unsigned = getTransactionEncoder().encode(compileTransaction(message));
  const signed = await sign(VersionedTransaction.deserialize(Uint8Array.from(unsigned)));
  const transaction = getTransactionDecoder().decode(signed.serialize());
  const signature = getSignatureFromTransaction(transaction);
  await rpc
    .sendTransaction(getBase64EncodedWireTransaction(transaction), {
      encoding: 'base64',
      preflightCommitment: 'confirmed',
    })
    .send();
  await waitForConfirmation(rpc, signature, CONFIRMATION_ATTEMPTS, explain);
  return signature;
}
