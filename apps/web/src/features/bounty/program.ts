import {
  AccountRole,
  address,
  getAddressDecoder,
  getAddressEncoder,
  getBase64Encoder,
  getI64Encoder,
  getProgramDerivedAddress,
  getU64Encoder,
} from '@solana/kit';

import { GRADES } from '@notchx/grading';
import type { Grade } from '@notchx/grading';

import type { AccountMeta, Address, Instruction, ReadonlyUint8Array } from '@solana/kit';

/** The NotchX bounty program on devnet (programs/notchx-bounty). */
export const BOUNTY_PROGRAM = address('Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx');
const SAS_PROGRAM = address('22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG');
const NOTCHX_CREDENTIAL = address('CF7U6aEtS5oLAmEkLqjr2HsCkQn5hpjV97Du7EYstVXi');
const NOTCHX_SCHEMA = address('ACUG6gCp4ZEiroBihrUzXXpbP7fj1V8FNtTNxFwq6sxG');
const SYSTEM_PROGRAM = address('11111111111111111111111111111111');

export const LAMPORTS_PER_SOL = 1_000_000_000n;
/** The program's own limit on how far away a deadline may be. */
export const MAX_DURATION_DAYS = 90;

/** Grades from worst to best: the program stores a target as its index here. */
const RANKED = GRADES.toReversed();

export function programRank(grade: Grade): number {
  return RANKED.indexOf(grade);
}

/** Anchor discriminators, from the program's IDL. */
const DISCRIMINATORS = {
  bounty: [237, 16, 105, 198, 19, 69, 242, 234],
  contribution: [182, 187, 14, 111, 72, 167, 242, 212],
  open: [228, 220, 155, 71, 199, 189, 60, 45],
  fund: [218, 188, 111, 221, 152, 113, 174, 7],
  claim: [62, 198, 214, 193, 213, 159, 108, 210],
  refund: [2, 96, 183, 251, 63, 208, 46, 46],
} as const;

/** Discriminator, mint, payee, target, deadline, total, paid flag and bump. */
export const BOUNTY_SIZE = 8 + 32 + 32 + 1 + 8 + 8 + 1 + 1;
const CONTRIBUTION_SIZE = 8 + 8 + 1;

/** Custom error codes, in the order the program declares them. */
const ERROR_MESSAGES = [
  'NotchX has no current grade for this token on Solana.',
  'The target must be a grade.',
  'The deadline must be in the future and at most 90 days away.',
  'The token already has that grade.',
  'The token does not have the target grade yet.',
  'The amount must be above zero.',
  'This bounty is already paid.',
  "This bounty's deadline has passed.",
  "This bounty's deadline has not passed yet.",
  'Arithmetic overflow.',
] as const;
const FIRST_ERROR_CODE = 6000;

export interface Bounty {
  readonly address: Address;
  readonly mint: Address;
  readonly payee: Address;
  readonly target: Grade;
  /** Unix seconds: payouts stop and refunds start. */
  readonly deadline: number;
  readonly lamports: bigint;
  readonly isPaid: boolean;
}

const addressBytes = (value: Address) => getAddressEncoder().encode(value);

function hasPrefix(bytes: Uint8Array, prefix: readonly number[]): boolean {
  return prefix.every((byte, index) => bytes[index] === byte);
}

/** Reads a bounty account; anything else, or a bounty with an unknown target, is undefined. */
export function decodeBounty(account: Address, data: Uint8Array): Bounty | undefined {
  if (data.length !== BOUNTY_SIZE || !hasPrefix(data, DISCRIMINATORS.bounty)) {
    return undefined;
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const target = RANKED[data[72] ?? -1];
  if (target === undefined) {
    return undefined;
  }
  return {
    address: account,
    mint: getAddressDecoder().decode(data.subarray(8, 40)),
    payee: getAddressDecoder().decode(data.subarray(40, 72)),
    target,
    deadline: Number(view.getBigInt64(73, true)),
    lamports: view.getBigUint64(81, true),
    isPaid: data[89] === 1,
  };
}

/** The lamports a contribution account holds for its contributor, or 0n if it is not one. */
export function decodeContribution(data: Uint8Array): bigint {
  const isContribution =
    data.length === CONTRIBUTION_SIZE && hasPrefix(data, DISCRIMINATORS.contribution);
  return isContribution
    ? new DataView(data.buffer, data.byteOffset, data.byteLength).getBigUint64(8, true)
    : 0n;
}

export interface BountyTerms {
  readonly mint: Address;
  readonly payee: Address;
  readonly target: Grade;
  readonly deadline: number;
}

export async function bountyAddress(terms: BountyTerms): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: BOUNTY_PROGRAM,
    seeds: [
      'bounty',
      addressBytes(terms.mint),
      addressBytes(terms.payee),
      Uint8Array.of(programRank(terms.target)),
      getI64Encoder().encode(terms.deadline),
    ],
  });
  return pda;
}

export async function contributionAddress(bounty: Address, contributor: Address): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: BOUNTY_PROGRAM,
    seeds: ['contribution', addressBytes(bounty), addressBytes(contributor)],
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

function instruction(
  accounts: readonly AccountMeta[],
  discriminator: readonly number[],
  ...fields: readonly ReadonlyUint8Array[]
): Instruction {
  return {
    programAddress: BOUNTY_PROGRAM,
    accounts,
    data: Uint8Array.from([...discriminator, ...fields.flatMap((bytes) => [...bytes])]),
  };
}

export function openInstruction(
  terms: BountyTerms & { creator: Address; attestation: Address; bounty: Address },
): Instruction {
  return instruction(
    [
      { address: terms.creator, role: AccountRole.WRITABLE_SIGNER },
      { address: terms.attestation, role: AccountRole.READONLY },
      { address: terms.bounty, role: AccountRole.WRITABLE },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
    ],
    DISCRIMINATORS.open,
    addressBytes(terms.mint),
    addressBytes(terms.payee),
    Uint8Array.of(programRank(terms.target)),
    getI64Encoder().encode(terms.deadline),
  );
}

export function fundInstruction(input: {
  contributor: Address;
  bounty: Address;
  contribution: Address;
  lamports: bigint;
}): Instruction {
  return instruction(
    [
      { address: input.contributor, role: AccountRole.WRITABLE_SIGNER },
      { address: input.bounty, role: AccountRole.WRITABLE },
      { address: input.contribution, role: AccountRole.WRITABLE },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
    ],
    DISCRIMINATORS.fund,
    getU64Encoder().encode(input.lamports),
  );
}

export function claimInstruction(input: {
  bounty: Address;
  attestation: Address;
  payee: Address;
}): Instruction {
  return instruction(
    [
      { address: input.bounty, role: AccountRole.WRITABLE },
      { address: input.attestation, role: AccountRole.READONLY },
      { address: input.payee, role: AccountRole.WRITABLE },
    ],
    DISCRIMINATORS.claim,
  );
}

export function refundInstruction(input: {
  contributor: Address;
  bounty: Address;
  contribution: Address;
}): Instruction {
  return instruction(
    [
      { address: input.contributor, role: AccountRole.WRITABLE_SIGNER },
      { address: input.bounty, role: AccountRole.WRITABLE },
      { address: input.contribution, role: AccountRole.WRITABLE },
    ],
    DISCRIMINATORS.refund,
  );
}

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
export function bountyErrorMessage(error: unknown): string | undefined {
  const match = CUSTOM_ERROR.exec(errorText(error));
  const code = Number((match?.[1] ?? match?.[2] ?? '').replace('#', ''));
  return ERROR_MESSAGES[code - FIRST_ERROR_CODE];
}

/** Decodes a base64 account data field from a JSON-RPC response. */
export function accountBytes(base64: string): Uint8Array {
  return Uint8Array.from(getBase64Encoder().encode(base64));
}

const DIGITS = /^\d{1,9}$/;

/** Lamports in a SOL amount typed by a person, such as "0.5"; undefined if it is not one. */
export function parseSol(text: string): bigint | undefined {
  const [whole = '', fraction = '0', ...rest] = text.trim().split('.');
  return rest.length > 0 || !DIGITS.test(whole) || !DIGITS.test(fraction)
    ? undefined
    : BigInt(whole) * LAMPORTS_PER_SOL + BigInt(fraction.padEnd(9, '0'));
}

const SOL = new Intl.NumberFormat('en-US', { maximumFractionDigits: 9 });

export function formatSol(lamports: bigint): string {
  const whole = (lamports / LAMPORTS_PER_SOL).toString();
  const fraction = (lamports % LAMPORTS_PER_SOL).toString().padStart(9, '0');
  // A decimal string keeps every lamport; a float would round them.
  const decimal = [whole, fraction].join('.') as Intl.StringNumericLiteral;
  return `${SOL.format(decimal)} SOL`;
}
