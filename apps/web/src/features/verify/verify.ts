import { z } from 'zod';

const MEMO_PATTERN = /^notchx-run-v1 run=(?<runId>\d+) sha256=(?<sha256>[\da-f]{64})$/;

export interface MemoClaim {
  readonly runId: number;
  readonly sha256: string;
}

/** Reads `notchx-run-v1 run=<id> sha256=<hex>`; anything else is not a NotchX commitment. */
export function parseMemo(text: string): MemoClaim | undefined {
  const groups = MEMO_PATTERN.exec(text)?.groups;
  return groups?.runId === undefined || groups.sha256 === undefined
    ? undefined
    : { runId: Number(groups.runId), sha256: groups.sha256 };
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The parts of a `getTransaction` (jsonParsed) response that hold the memo. */
const instruction = z.object({ program: z.string().optional(), parsed: z.unknown() });
const message = z.object({ instructions: z.array(instruction) });
const transactionResult = z.object({
  meta: z.object({ err: z.unknown() }).nullable(),
  transaction: z.object({ message }),
});
const transactionSchema = z.object({ result: transactionResult.nullable() });

export interface OnChainMemo {
  readonly memo: string | undefined;
  readonly isSuccessful: boolean;
}

export function readMemo(response: unknown): OnChainMemo | undefined {
  const result = transactionSchema.parse(response).result;
  if (result === null) {
    return undefined;
  }
  const memo = result.transaction.message.instructions.find(
    (instruction) => instruction.program === 'spl-memo' && typeof instruction.parsed === 'string',
  )?.parsed;
  return {
    memo: typeof memo === 'string' ? memo : undefined,
    isSuccessful: result.meta?.err === null,
  };
}

export interface VerificationInput {
  readonly runId: number;
  readonly payloadUrl: string;
  readonly rpcUrl: string;
  readonly signature: string;
}

export interface Verification {
  readonly computedSha256: string;
  readonly memo: string | undefined;
  readonly claim: MemoClaim | undefined;
  readonly isTransactionSuccessful: boolean;
  /** The transaction succeeded and its memo names this run and the payload's hash. */
  readonly isVerified: boolean;
}

/** Hashes the payload and reads the memo straight from Solana, without trusting NotchX. */
export async function verifyRun(
  input: VerificationInput,
  fetcher: typeof fetch = fetch,
): Promise<Verification> {
  const [payloadResponse, rpcResponse] = await Promise.all([
    fetcher(input.payloadUrl),
    fetcher(input.rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getTransaction',
        params: [
          input.signature,
          { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' },
        ],
      }),
    }),
  ]);
  if (!payloadResponse.ok || !rpcResponse.ok) {
    throw new Error('Could not load the payload or the transaction. Try again.');
  }
  const [payload, rpcBody] = await Promise.all([
    payloadResponse.text(),
    rpcResponse.json() as Promise<unknown>,
  ]);
  const computedSha256 = await sha256Hex(payload);
  const onChain = readMemo(rpcBody);
  const claim = onChain?.memo === undefined ? undefined : parseMemo(onChain.memo);
  const isTransactionSuccessful = onChain?.isSuccessful ?? false;
  return {
    computedSha256,
    memo: onChain?.memo,
    claim,
    isTransactionSuccessful,
    isVerified:
      isTransactionSuccessful && claim?.runId === input.runId && claim.sha256 === computedSha256,
  };
}
