import { describe, expect, it, vi } from 'vitest';

import { parseMemo, readMemo, sha256Hex, verifyRun } from './verify.ts';

const PAYLOAD = '{"version":"notchx-run-v1"}';
const INPUT = {
  runId: 4,
  payloadUrl: 'https://api.test/v1/runs/4/payload',
  rpcUrl: 'https://rpc.test',
  signature: 'sig',
};

function transaction(memo: string, error: unknown = null) {
  return {
    jsonrpc: '2.0',
    result: {
      meta: { err: error },
      transaction: { message: { instructions: [{ program: 'spl-memo', parsed: memo }] } },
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

describe('readMemo', () => {
  it('returns undefined for an unknown transaction', () => {
    expect(readMemo({ jsonrpc: '2.0', result: null })).toBeUndefined();
  });
});

describe('verifyRun', () => {
  it('verifies when the on-chain memo names the run and the payload hash', async () => {
    const sha256 = await sha256Hex(PAYLOAD);

    const result = await verifyRun(
      INPUT,
      fetcherFor(transaction(`notchx-run-v1 run=4 sha256=${sha256}`)),
    );

    expect(result).toMatchObject({ computedSha256: sha256, isVerified: true });
  });

  it.each([
    ['a different payload', transaction(`notchx-run-v1 run=4 sha256=${'0'.repeat(64)}`)],
    ['another run', undefined],
    ['a failed transaction', undefined],
  ])('fails for %s', async (label, body) => {
    const sha256 = await sha256Hex(PAYLOAD);
    const memoBody =
      body ??
      (label === 'another run'
        ? transaction(`notchx-run-v1 run=5 sha256=${sha256}`)
        : transaction(`notchx-run-v1 run=4 sha256=${sha256}`, { InstructionError: [0, 'x'] }));

    await expect(verifyRun(INPUT, fetcherFor(memoBody))).resolves.toMatchObject({
      isVerified: false,
    });
  });
});
