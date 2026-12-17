import {
  AccountRole,
  address,
  getAddressDecoder,
  getBase58Decoder,
  getProgramDerivedAddress,
} from '@solana/kit';

import { GRADES } from '@notchx/grading';
import type { Grade } from '@notchx/grading';

import { addressBytes, customErrorCode, hasDiscriminator, SYSTEM_PROGRAM } from './codec.ts';

import type { Address, Instruction } from '@solana/kit';

/** The NotchX receipts program on devnet (programs/notchx-receipts). */
export const RECEIPT_PROGRAM = address('Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx');
const SAS_PROGRAM = address('22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG');
const NOTCHX_CREDENTIAL = address('CF7U6aEtS5oLAmEkLqjr2HsCkQn5hpjV97Du7EYstVXi');
const NOTCHX_SCHEMA = address('ACUG6gCp4ZEiroBihrUzXXpbP7fj1V8FNtTNxFwq6sxG');

/** Grades from worst to best: the program stores a grade as its index here. */
const RANKED = GRADES.toReversed();

/** Anchor discriminators, from the program's IDL. */
const RECEIPT_ACCOUNT = [39, 154, 73, 106, 80, 102, 145, 153];
const POST = [223, 96, 234, 236, 158, 106, 145, 94];
const POST_WITH_EXITS = [213, 169, 38, 163, 105, 59, 26, 84];

/** Discriminator, mint, caller, grade, run id, posting time, bump, take profit and stop loss. */
export const RECEIPT_SIZE = 8 + 32 + 32 + 1 + 4 + 8 + 1 + 2 + 2;
/** Receipts posted before exits existed end at the bump. */
const LEGACY_RECEIPT_SIZE = RECEIPT_SIZE - 4;
/** Every receipt starts with these bytes: list them all with one memcmp at offset 0. */
export const RECEIPT_ACCOUNT_BASE58 = getBase58Decoder().decode(Uint8Array.from(RECEIPT_ACCOUNT));
/** The exits a receipt can carry, in basis points from the entry price, as the program checks. */
export const EXIT_LIMITS = {
  minBps: 100,
  maxTakeProfitBps: 50_000,
  maxStopLossBps: 9900,
} as const;
const MINT_OFFSET = 8;
const CALLER_OFFSET = 40;

/** A wallet's permanent call on a token, stamped with the token's grade at the time. */
export interface Receipt {
  readonly address: Address;
  readonly mint: Address;
  readonly caller: Address;
  readonly grade: Grade;
  /** The NotchX run that gave that grade. */
  readonly runId: number;
  /** Unix seconds. */
  readonly postedAt: number;
  /** Where the caller takes profit: basis points above the entry price, null for none. */
  readonly takeProfitBps: number | null;
  /** Where the caller stops a loss: basis points below the entry price, null for none. */
  readonly stopLossBps: number | null;
}

/** Reads a receipt account; anything else is undefined. */
export function decodeReceipt(account: Address, data: Uint8Array): Receipt | undefined {
  const grade = RANKED[data[72] ?? -1];
  if (
    grade === undefined ||
    (data.length !== RECEIPT_SIZE && data.length !== LEGACY_RECEIPT_SIZE) ||
    !hasDiscriminator(data, RECEIPT_ACCOUNT)
  ) {
    return undefined;
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const decoder = getAddressDecoder();
  const exit = (offset: number) =>
    data.length === RECEIPT_SIZE && view.getUint16(offset, true) > 0
      ? view.getUint16(offset, true)
      : null;
  return {
    address: account,
    mint: decoder.decode(data.subarray(MINT_OFFSET, CALLER_OFFSET)),
    caller: decoder.decode(data.subarray(CALLER_OFFSET, 72)),
    grade,
    runId: view.getUint32(73, true),
    postedAt: Number(view.getBigInt64(77, true)),
    takeProfitBps: exit(86),
    stopLossBps: exit(88),
  };
}

/** A receipt's UTC day: a wallet holds one receipt per token and day. */
export function receiptDay(unixSeconds: number): number {
  return Math.floor(unixSeconds / 86_400);
}

function u16Bytes(value: number): Uint8Array {
  const bytes = new Uint8Array(2);
  new DataView(bytes.buffer).setUint16(0, value, true);
  return bytes;
}

function u32Bytes(value: number): Uint8Array {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, true);
  return bytes;
}

export async function receiptAddress(
  mint: Address,
  caller: Address,
  day: number,
): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: RECEIPT_PROGRAM,
    seeds: ['receipt', addressBytes(mint), addressBytes(caller), u32Bytes(day)],
  });
  return pda;
}

/** Where the NotchX engine keeps the mint's current grade on the Solana Attestation Service. */
export async function attestationAddress(mint: Address): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: SAS_PROGRAM,
    seeds: [
      'attestation',
      addressBytes(NOTCHX_CREDENTIAL),
      addressBytes(NOTCHX_SCHEMA),
      addressBytes(mint),
    ],
  });
  return pda;
}

export function postInstruction(input: {
  caller: Address;
  attestation: Address;
  receipt: Address;
  mint: Address;
  /** Today's UTC day (receiptDay), the one `receipt` was derived for. */
  day: number;
  /** Exits to fix in the receipt, in basis points; see EXIT_LIMITS. Without them, none. */
  exits?: { readonly takeProfitBps: number; readonly stopLossBps: number };
}): Instruction {
  const head = [...addressBytes(input.mint), ...u32Bytes(input.day)];
  const data =
    input.exits === undefined
      ? [...POST, ...head]
      : [
          ...POST_WITH_EXITS,
          ...head,
          ...u16Bytes(input.exits.takeProfitBps),
          ...u16Bytes(input.exits.stopLossBps),
        ];
  return {
    programAddress: RECEIPT_PROGRAM,
    accounts: [
      { address: input.caller, role: AccountRole.WRITABLE_SIGNER },
      { address: input.attestation, role: AccountRole.READONLY },
      { address: input.receipt, role: AccountRole.WRITABLE },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
    ],
    data: Uint8Array.from(data),
  };
}

/** By custom error code: the system program's "already in use", then the program's own. */
const ERROR_MESSAGES = new Map([
  [0, 'This wallet already called this token today (UTC). Call it again tomorrow.'],
  [6000, 'NotchX has no current grade for this token on Solana.'],
  [6001, 'The UTC day changed while you signed. Try again.'],
  [6002, 'Exits go from 1% to 500% up (take profit) and 1% to 99% down (stop loss).'],
]);

/** A readable message for a program error in a failed transaction, from any layer. */
export function receiptErrorMessage(error: unknown): string | undefined {
  const code = customErrorCode(error);
  return code === undefined ? undefined : ERROR_MESSAGES.get(code);
}
