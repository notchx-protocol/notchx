import { describe, expect, it, vi } from 'vitest';

import { LEAGUE_ADMIN } from '@notchx/programs';

import {
  COMMIT_AUTHORITY,
  parseMemo,
  payloadTime,
  readMemo,
  sha256Hex,
  verifyRun,
} from './verify.ts';

const AS_OF = '2026-12-14T00:00:00.000Z';
const PAYLOAD = JSON.stringify({ version: 'notchx-run-v1', asOf: AS_OF });
/** Half a minute after the run, like a real commitment. */
const BLOCK_TIME = Date.parse(AS_OF) / 1000 + 30;
const INPUT = {
  runId: 4,
  payloadUrl: 'https://api.test/v1/runs/4/payload',
  rpcUrl: 'https://rpc.test',
  signature: 'sig',
};

interface TransactionOptions {
  readonly error?: unknown;
  readonly signer?: string;
  readonly blockTime?: number | null;
}

const memoFor = (runId: number, sha256: string) =>
  `notchx-run-v1 run=${String(runId)} sha256=${sha256}`;

function transaction(memo: string, options: TransactionOptions = {}) {
  const { error = null, signer = COMMIT_AUTHORITY, blockTime = BLOCK_TIME } = options;
  return {
    jsonrpc: '2.0',
    result: {
      blockTime,
      meta: { err: error },
      transaction: {
        message: {
          accountKeys: [
            { pubkey: signer, signer: true },
            { pubkey: 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr', signer: false },
          ],
          instructions: [{ program: 'spl-memo', parsed: memo }],
        },
      },
    },
  };
}

function fetcherFor(memoBody: unknown) {
  return vi.fn<typeof fetch>((url) =>
    Promise.resolve(url === INPUT.rpcUrl ? Response.json(memoBody) : new Response(PAYLOAD)),
  );
}

describe('parseMemo', () => {
  it('reads run id and hash, and rejects other memos', () => {
    expect(parseMemo(`notchx-run-v1 run=4 sha256=${'a'.repeat(64)}`)).toStrictEqual({
      runId: 4,
      sha256: 'a'.repeat(64),
    });
    expect(parseMemo('hello')).toBeUndefined();
  });
});

describe('COMMIT_AUTHORITY', () => {
  it('is the wallet the indexer signs with, which also runs the league', () => {
    expect(COMMIT_AUTHORITY).toBe(LEAGUE_ADMIN);
  });
});

describe('payloadTime', () => {
  it('reads asOf, and nothing from a payload without one', () => {
    expect(payloadTime(PAYLOAD)).toBe(Date.parse(AS_OF) / 1000);
    expect(payloadTime('{"version":"notchx-run-v1"}')).toBeUndefined();
    expect(payloadTime('not json')).toBeUndefined();
  });
});

describe('readMemo', () => {
  it('returns undefined for an unknown transaction', () => {
    expect(readMemo({ jsonrpc: '2.0', result: null })).toBeUndefined();
  });
});

describe('verifyRun', () => {
  it('verifies when the on-chain memo names the run and the payload hash', async () => {
    const sha256 = await sha256Hex(PAYLOAD);

    const body = transaction(memoFor(4, sha256));

    const result = await verifyRun(INPUT, fetcherFor(body));

    expect(result).toMatchObject({ computedSha256: sha256, isVerified: true });
  });

  it.each([
    ['a different payload', () => transaction(memoFor(4, '0'.repeat(64)))],
    ['another run', (sha256: string) => transaction(memoFor(5, sha256))],
    [
      'a failed transaction',
      (sha256: string) =>
        transaction(memoFor(4, sha256), { error: { InstructionError: [0, 'x'] } }),
    ],
    [
      'another signer',
      (sha256: string) => transaction(memoFor(4, sha256), { signer: 'Attacker'.padEnd(44, '1') }),
    ],
    [
      'a commitment a day later',
      (sha256: string) => transaction(memoFor(4, sha256), { blockTime: BLOCK_TIME + 86_400 }),
    ],
    [
      'a transaction with no block time',
      (sha256: string) => transaction(memoFor(4, sha256), { blockTime: null }),
    ],
  ])('fails for %s', async (_label, bodyFor) => {
    const body = bodyFor(await sha256Hex(PAYLOAD));

    await expect(verifyRun(INPUT, fetcherFor(body))).resolves.toMatchObject({
      isVerified: false,
    });
  });
});
