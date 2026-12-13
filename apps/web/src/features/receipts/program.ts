import {
  AccountRole,
  address,
  getAddressDecoder,
  getAddressEncoder,
  getBase64Encoder,
  getProgramDerivedAddress,
} from '@solana/kit';

import { GRADES } from '@notchx/grading';
import type { Grade } from '@notchx/grading';

import type { Address, Instruction } from '@solana/kit';

/** The NotchX receipts program on devnet (programs/notchx-receipts). */
export const RECEIPT_PROGRAM = address('Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx');
const SAS_PROGRAM = address('22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG');
const NOTCHX_CREDENTIAL = address('CF7U6aEtS5oLAmEkLqjr2HsCkQn5hpjV97Du7EYstVXi');
const NOTCHX_SCHEMA = address('ACUG6gCp4ZEiroBihrUzXXpbP7fj1V8FNtTNxFwq6sxG');
const SYSTEM_PROGRAM = address('11111111111111111111111111111111');

/** Grades from worst to best: the program stores a grade as its index here. */
const RANKED = GRADES.toReversed();

/** Anchor discriminators, from the program's IDL. */
const RECEIPT_ACCOUNT = [39, 154, 73, 106, 80, 102, 145, 153];
const POST = [223, 96, 234, 236, 158, 106, 145, 94];

/** Discriminator, mint, caller, grade, run id, posting time and bump. */
export const RECEIPT_SIZE = 8 + 32 + 32 + 1 + 4 + 8 + 1;
export const MINT_OFFSET = 8;
export const CALLER_OFFSET = 40;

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
}

/** Reads a receipt account; anything else is undefined. */
export function decodeReceipt(account: Address, data: Uint8Array): Receipt | undefined {
  const grade = RANKED[data[72] ?? -1];
  if (
    grade === undefined ||
    data.length !== RECEIPT_SIZE ||
    RECEIPT_ACCOUNT.some((byte, index) => data[index] !== byte)
  ) {
    return undefined;
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const decoder = getAddressDecoder();
  return {
    address: account,
    mint: decoder.decode(data.subarray(MINT_OFFSET, CALLER_OFFSET)),
    caller: decoder.decode(data.subarray(CALLER_OFFSET, 72)),
    grade,
    runId: view.getUint32(73, true),
    postedAt: Number(view.getBigInt64(77, true)),
  };
}

const addressBytes = (value: Address) => getAddressEncoder().encode(value);

export async function receiptAddress(mint: Address, caller: Address): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: RECEIPT_PROGRAM,
    seeds: ['receipt', addressBytes(mint), addressBytes(caller)],
  });
  return pda;
}

/** Where the NotchX indexer keeps the mint's current grade on the Solana Attestation Service. */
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
}): Instruction {
  return {
    programAddress: RECEIPT_PROGRAM,
    accounts: [
      { address: input.caller, role: AccountRole.WRITABLE_SIGNER },
      { address: input.attestation, role: AccountRole.READONLY },
      { address: input.receipt, role: AccountRole.WRITABLE },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
    ],
    data: Uint8Array.from([...POST, ...addressBytes(input.mint)]),
  };
}

/** By custom error code: the system program's "already in use", then the program's own. */
const ERROR_MESSAGES = new Map([
  [0, 'This wallet already has a receipt for this token.'],
  [6000, 'NotchX has no current grade for this token on Solana.'],
]);

/** Everything an error says about itself: message, fields and causes. */
function errorText(error: unknown, depth = 0): string {
  if (!(error instanceof Error)) {
    return JSON.stringify(error, (_, value: unknown) =>
      typeof value === 'bigint' ? value.toString() : value,
    );
  }
  const own = errorText(Object.fromEntries(Object.entries(error)), depth + 1);
  return depth < 3 ? `${error.message} ${own} ${errorText(error.cause, depth + 1)}` : own;
}

// Kit returns RPC numbers as bigints, which `errorText` writes as strings.
const CUSTOM_ERROR = /"Custom":"?(\d+)|custom program error: (0x[\da-f]+|#?\d+)/i;

/** A readable message for a program error in a failed transaction, from any layer. */
export function receiptErrorMessage(error: unknown): string | undefined {
  const match = CUSTOM_ERROR.exec(errorText(error));
  const code = match?.[1] ?? match?.[2];
  return code === undefined ? undefined : ERROR_MESSAGES.get(Number(code.replace('#', '')));
}

/** Decodes a base64 account data field from a JSON-RPC response. */
export function accountBytes(base64: string): Uint8Array {
  return Uint8Array.from(getBase64Encoder().encode(base64));
}
