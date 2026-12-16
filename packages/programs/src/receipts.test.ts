import { address, getAddressEncoder } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import {
  attestationAddress,
  decodeReceipt,
  postInstruction,
  receiptAddress,
  receiptDay,
  RECEIPT_SIZE,
  receiptErrorMessage,
} from './receipts.ts';

const MINT = address('2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM');
const CALLER = address('7ThWmmKvpFHn7RPwYuYdPYy5SmuCoEHjWDae8ug2EE8x');
const RECEIPT = address('Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx');

function receiptBytes(grade: number): Uint8Array {
  const data = new Uint8Array(RECEIPT_SIZE);
  data.set([39, 154, 73, 106, 80, 102, 145, 153]);
  data.set(getAddressEncoder().encode(MINT), 8);
  data.set(getAddressEncoder().encode(CALLER), 40);
  data[72] = grade;
  const view = new DataView(data.buffer);
  view.setUint32(73, 35, true);
  view.setBigInt64(77, 1_800_000_000n, true);
  return data;
}

describe('receipts program client', () => {
  it('derives the attestation address the NotchX engine writes to', async () => {
    // Read from devnet: the attestation of this mint in run 30.
    await expect(attestationAddress(MINT)).resolves.toBe(
      'H75PGv24q7D1XXxBigqHRpi2H5WpsqSf9Hkpw5imd6o6',
    );
  });

  it('derives one receipt address per wallet, token and UTC day', async () => {
    const day = receiptDay(1_800_000_000);
    expect(day).toBe(20_833);
    expect(receiptDay(20_834 * 86_400 - 1)).toBe(day);
    expect(receiptDay(20_834 * 86_400)).toBe(day + 1);
    // From `solana find-program-derived-address` with the program's seeds.
    await expect(receiptAddress(MINT, CALLER, day)).resolves.toBe(
      'FqW7GWhxFEPkmmEnZRt89hYTrwh7jcCJseaWHEzTgr4P',
    );
    await expect(receiptAddress(MINT, CALLER, day + 1)).resolves.not.toBe(
      'FqW7GWhxFEPkmmEnZRt89hYTrwh7jcCJseaWHEzTgr4P',
    );
  });

  it('reads receipt accounts, grades ranked from D to AAA, and rejects anything else', () => {
    expect(decodeReceipt(RECEIPT, receiptBytes(3))).toStrictEqual({
      address: RECEIPT,
      mint: MINT,
      caller: CALLER,
      grade: 'CCC',
      runId: 35,
      postedAt: 1_800_000_000,
    });
    expect(decodeReceipt(RECEIPT, receiptBytes(9))?.grade).toBe('AAA');
    expect(decodeReceipt(RECEIPT, receiptBytes(10))).toBeUndefined();
    expect(decodeReceipt(RECEIPT, receiptBytes(3).subarray(1))).toBeUndefined();
    expect(decodeReceipt(RECEIPT, receiptBytes(3).fill(0, 0, 1))).toBeUndefined();
  });

  it('encodes the post instruction as the IDL does', () => {
    const post = postInstruction({
      caller: CALLER,
      attestation: CALLER,
      receipt: RECEIPT,
      mint: MINT,
      day: 20_833,
    });
    expect(post.data?.subarray(0, 8)).toStrictEqual(
      Uint8Array.of(223, 96, 234, 236, 158, 106, 145, 94),
    );
    expect(post.data?.subarray(8, 40)).toStrictEqual(
      Uint8Array.from(getAddressEncoder().encode(MINT)),
    );
    // The day as a little-endian u32: 20,833 = 0x5161.
    expect(post.data?.subarray(40)).toStrictEqual(Uint8Array.of(0x61, 0x51, 0, 0));
    expect(post.accounts).toHaveLength(4);
  });

  it('turns a failed post into its message', () => {
    expect(receiptErrorMessage({ InstructionError: [0, { Custom: 6000 }] })).toBe(
      'NotchX has no current grade for this token on Solana.',
    );
    expect(receiptErrorMessage({ InstructionError: [0n, { Custom: 0n }] })).toBe(
      'This wallet already called this token today (UTC). Call it again tomorrow.',
    );
    expect(receiptErrorMessage(new Error('custom program error: 0x1770'))).toBe(
      'NotchX has no current grade for this token on Solana.',
    );
    expect(receiptErrorMessage(new Error('Blockhash not found'))).toBeUndefined();
  });
});
