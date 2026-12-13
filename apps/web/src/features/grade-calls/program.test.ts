import { address, getAddressEncoder } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import {
  attestationAddress,
  CALL_SIZE,
  callErrorMessage,
  decodeCall,
  decodePosition,
  formatSol,
  openInstruction,
  parseSol,
  payout,
  programRank,
  stakeInstruction,
} from './program.ts';

const MINT = address('2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM');
const PAYEE = address('7ThWmmKvpFHn7RPwYuYdPYy5SmuCoEHjWDae8ug2EE8x');
const CALL = address('Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx');
const SOL = 1_000_000_000n;

function callBytes(target: number, outcome: number): Uint8Array {
  const data = new Uint8Array(CALL_SIZE);
  data.set([62, 231, 169, 58, 154, 150, 83, 196]);
  data.set(getAddressEncoder().encode(MINT), 8);
  data.set(getAddressEncoder().encode(PAYEE), 40);
  const view = new DataView(data.buffer);
  data[72] = target;
  view.setBigInt64(73, 1_800_000_000n, true);
  view.setBigUint64(81, 3n * SOL, true);
  view.setBigUint64(89, SOL, true);
  data[97] = outcome;
  return data;
}

describe('grade-call program client', () => {
  it('derives the attestation address the NotchX indexer writes to', async () => {
    // Read from devnet: the attestation of this mint in run 30.
    await expect(attestationAddress(MINT)).resolves.toBe(
      'H75PGv24q7D1XXxBigqHRpi2H5WpsqSf9Hkpw5imd6o6',
    );
  });

  it('ranks grades from D to AAA, as the program does', () => {
    expect([programRank('D'), programRank('CCC'), programRank('AAA')]).toStrictEqual([0, 3, 9]);
  });

  it('reads call accounts and rejects anything else', () => {
    expect(decodeCall(CALL, callBytes(8, 1))).toStrictEqual({
      address: CALL,
      mint: MINT,
      payee: PAYEE,
      target: 'AA',
      deadline: 1_800_000_000,
      backed: 3n * SOL,
      doubted: SOL,
      outcome: 'backed',
    });
    expect(decodeCall(CALL, callBytes(10, 0))).toBeUndefined();
    expect(decodeCall(CALL, callBytes(8, 4))).toBeUndefined();
    expect(decodeCall(CALL, callBytes(8, 0).subarray(1))).toBeUndefined();
    expect(decodePosition(callBytes(8, 0))).toBeUndefined();
  });

  it('pays out as the program does', () => {
    const call = { backed: 3n * SOL, doubted: SOL };
    const alice = { backed: SOL, doubted: 0n };
    const carol = { backed: 0n, doubted: SOL };
    // A 4 SOL pot: backers split it less the team's 10%, doubters split all of it.
    expect(payout(call, alice, 'backed')).toBe(1_200_000_000n);
    expect(payout(call, carol, 'backed')).toBe(0n);
    expect(payout(call, carol, 'doubted')).toBe(4n * SOL);
    expect(payout(call, alice, 'void')).toBe(SOL);
    expect(payout(call, alice, 'open')).toBe(0n);
  });

  it('encodes instructions with their arguments in IDL order', () => {
    const open = openInstruction({
      creator: PAYEE,
      attestation: PAYEE,
      call: CALL,
      mint: MINT,
      payee: PAYEE,
      target: 'AA',
      deadline: 1_800_000_000,
    });
    expect(open.data).toHaveLength(8 + 32 + 32 + 1 + 8);
    expect(open.data?.[72]).toBe(8);
    expect(open.accounts).toHaveLength(4);
    const stake = stakeInstruction({
      owner: PAYEE,
      call: CALL,
      attestation: PAYEE,
      position: PAYEE,
      lamports: SOL,
      isBack: false,
    });
    expect(stake.data).toHaveLength(8 + 8 + 1);
    expect(stake.data?.[16]).toBe(0);
  });

  it('turns a program error into its message', () => {
    expect(callErrorMessage({ InstructionError: [0, { Custom: 6004 }] })).toBe(
      'The token does not have the target grade yet.',
    );
    expect(callErrorMessage({ InstructionError: [0n, { Custom: 6003n }] })).toBe(
      'The token already has that grade.',
    );
    expect(callErrorMessage(new Error('custom program error: 0x1773'))).toBe(
      'The token already has that grade.',
    );
    expect(callErrorMessage(new Error('Blockhash not found'))).toBeUndefined();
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
    expect(formatSol(9_469_951_737n, true)).toBe('9.469 SOL');
  });
});
