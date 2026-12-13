import { address, getAddressEncoder } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import {
  attestationAddress,
  BOUNTY_SIZE,
  bountyErrorMessage,
  decodeBounty,
  decodeContribution,
  formatSol,
  openInstruction,
  parseSol,
  programRank,
} from './program.ts';

const MINT = address('2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM');
const PAYEE = address('7ThWmmKvpFHn7RPwYuYdPYy5SmuCoEHjWDae8ug2EE8x');
const BOUNTY = address('Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx');

function bountyBytes(target: number, isPaid: boolean): Uint8Array {
  const data = new Uint8Array(BOUNTY_SIZE);
  data.set([237, 16, 105, 198, 19, 69, 242, 234]);
  data.set(getAddressEncoder().encode(MINT), 8);
  data.set(getAddressEncoder().encode(PAYEE), 40);
  const view = new DataView(data.buffer);
  data[72] = target;
  view.setBigInt64(73, 1_800_000_000n, true);
  view.setBigUint64(81, 2_500_000_000n, true);
  data[89] = isPaid ? 1 : 0;
  return data;
}

describe('bounty program client', () => {
  it('derives the attestation address the NotchX indexer writes to', async () => {
    // Read from devnet: the attestation of this mint in run 30.
    await expect(attestationAddress(MINT)).resolves.toBe(
      'H75PGv24q7D1XXxBigqHRpi2H5WpsqSf9Hkpw5imd6o6',
    );
  });

  it('ranks grades from D to AAA, as the program does', () => {
    expect([programRank('D'), programRank('CCC'), programRank('AAA')]).toStrictEqual([0, 3, 9]);
  });

  it('reads bounty accounts and rejects anything else', () => {
    expect(decodeBounty(BOUNTY, bountyBytes(8, true))).toStrictEqual({
      address: BOUNTY,
      mint: MINT,
      payee: PAYEE,
      target: 'AA',
      deadline: 1_800_000_000,
      lamports: 2_500_000_000n,
      isPaid: true,
    });
    expect(decodeBounty(BOUNTY, bountyBytes(10, false))).toBeUndefined();
    expect(decodeBounty(BOUNTY, bountyBytes(8, false).subarray(1))).toBeUndefined();
    expect(decodeContribution(bountyBytes(8, false))).toBe(0n);
  });

  it('encodes open with its arguments in IDL order', () => {
    const instruction = openInstruction({
      creator: PAYEE,
      attestation: PAYEE,
      bounty: BOUNTY,
      mint: MINT,
      payee: PAYEE,
      target: 'AA',
      deadline: 1_800_000_000,
    });
    expect(instruction.data).toHaveLength(8 + 32 + 32 + 1 + 8);
    expect(instruction.data?.[72]).toBe(8);
    expect(instruction.accounts).toHaveLength(4);
  });

  it('turns a program error into its message', () => {
    expect(bountyErrorMessage({ InstructionError: [0, { Custom: 6004 }] })).toBe(
      'The token does not have the target grade yet.',
    );
    expect(bountyErrorMessage({ InstructionError: [0n, { Custom: 6003n }] })).toBe(
      'The token already has that grade.',
    );
    expect(bountyErrorMessage(new Error('custom program error: 0x1773'))).toBe(
      'The token already has that grade.',
    );
    expect(bountyErrorMessage(new Error('Blockhash not found'))).toBeUndefined();
  });

  it('reads and writes SOL amounts exactly', () => {
    expect([parseSol('0.5'), parseSol(' 2 '), parseSol('0.000000001')]).toStrictEqual([
      500_000_000n,
      2_000_000_000n,
      1n,
    ]);
    expect([parseSol(''), parseSol('-1'), parseSol('1.0000000001'), parseSol('1e3')]).toStrictEqual(
      [undefined, undefined, undefined, undefined],
    );
    expect([formatSol(2_500_000_000n), formatSol(3_000_000_000n)]).toStrictEqual([
      '2.5 SOL',
      '3 SOL',
    ]);
  });
});
