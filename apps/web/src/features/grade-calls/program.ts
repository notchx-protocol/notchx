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

/** The NotchX grade-call program on devnet (programs/notchx-bounty). */
export const CALL_PROGRAM = address('Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx');
const SAS_PROGRAM = address('22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG');
const NOTCHX_CREDENTIAL = address('CF7U6aEtS5oLAmEkLqjr2HsCkQn5hpjV97Du7EYstVXi');
const NOTCHX_SCHEMA = address('ACUG6gCp4ZEiroBihrUzXXpbP7fj1V8FNtTNxFwq6sxG');
const SYSTEM_PROGRAM = address('11111111111111111111111111111111');

export const LAMPORTS_PER_SOL = 1_000_000_000n;
/** The program's own limit on how far away a deadline may be. */
export const MAX_DURATION_DAYS = 90;
/** The team's cut of the pot when backers win, in basis points. */
export const TEAM_CUT_BPS = 1000n;

/** Grades from worst to best: the program stores a target as its index here. */
const RANKED = GRADES.toReversed();

export function programRank(grade: Grade): number {
  return RANKED.indexOf(grade);
}

/** Anchor discriminators, from the program's IDL. */
const DISCRIMINATORS = {
  call: [62, 231, 169, 58, 154, 150, 83, 196],
  position: [170, 188, 143, 228, 122, 64, 247, 208],
  open: [228, 220, 155, 71, 199, 189, 60, 45],
  stake: [206, 176, 202, 18, 200, 209, 179, 108],
  settle: [175, 42, 185, 87, 144, 131, 102, 212],
  collect: [208, 47, 194, 155, 17, 98, 82, 236],
} as const;

/** Discriminator, mint, payee, target, deadline, both pools, outcome and bump. */
export const CALL_SIZE = 8 + 32 + 32 + 1 + 8 + 8 + 8 + 1 + 1;
const POSITION_SIZE = 8 + 8 + 8 + 1;

/** Custom error codes, in the order the program declares them. */
const ERROR_MESSAGES = [
  'NotchX has no current grade for this token on Solana.',
  'The target must be a grade.',
  'The deadline must be in the future and at most 90 days away.',
  'The token already has that grade.',
  'The token does not have the target grade yet.',
  'The amount must be above zero.',
  'This call is already settled.',
  "This call's deadline has passed.",
  'This call is not settled yet.',
  'Arithmetic overflow.',
] as const;
const FIRST_ERROR_CODE = 6000;

/** Open, then who won: backers once the grade got there, doubters once the deadline passed. */
const OUTCOMES = ['open', 'backed', 'doubted', 'void'] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** Lamports on each side: a call's pools, or one holder's position in it. */
export interface Stakes {
  readonly backed: bigint;
  readonly doubted: bigint;
}

export interface GradeCall extends Stakes {
  readonly address: Address;
  readonly mint: Address;
  readonly payee: Address;
  readonly target: Grade;
  /** Unix seconds: staking stops and doubters win if the call is still open. */
  readonly deadline: number;
  readonly outcome: Outcome;
}

const addressBytes = (value: Address) => getAddressEncoder().encode(value);

function hasPrefix(bytes: Uint8Array, prefix: readonly number[]): boolean {
  return prefix.every((byte, index) => bytes[index] === byte);
}

const viewOf = (data: Uint8Array) => new DataView(data.buffer, data.byteOffset, data.byteLength);

/** Reads a call account; anything else, or a call with an unknown field, is undefined. */
export function decodeCall(account: Address, data: Uint8Array): GradeCall | undefined {
  if (data.length !== CALL_SIZE || !hasPrefix(data, DISCRIMINATORS.call)) {
    return undefined;
  }
  const view = viewOf(data);
  const target = RANKED[data[72] ?? -1];
  const outcome = OUTCOMES[data[97] ?? -1];
  if (target === undefined || outcome === undefined) {
    return undefined;
  }
  return {
    address: account,
    mint: getAddressDecoder().decode(data.subarray(8, 40)),
    payee: getAddressDecoder().decode(data.subarray(40, 72)),
    target,
    deadline: Number(view.getBigInt64(73, true)),
    backed: view.getBigUint64(81, true),
    doubted: view.getBigUint64(89, true),
    outcome,
  };
}

/** A position's stakes, or undefined if the account is not a position. */
export function decodePosition(data: Uint8Array): Stakes | undefined {
  if (data.length !== POSITION_SIZE || !hasPrefix(data, DISCRIMINATORS.position)) {
    return undefined;
  }
  const view = viewOf(data);
  return { backed: view.getBigUint64(8, true), doubted: view.getBigUint64(16, true) };
}

const teamCut = (pot: bigint) => (pot * TEAM_CUT_BPS) / 10_000n;

/**
 * What a position takes from a call with these pools that ends with `outcome`, rounded down
 * as the program does: the winning side splits the pot, less the team's cut if backers win.
 */
export function payout(call: Stakes, position: Stakes, outcome: Outcome): bigint {
  const pot = call.backed + call.doubted;
  switch (outcome) {
    case 'open': {
      return 0n;
    }
    case 'void': {
      return position.backed + position.doubted;
    }
    case 'backed': {
      return call.backed === 0n ? 0n : ((pot - teamCut(pot)) * position.backed) / call.backed;
    }
    case 'doubted': {
      return call.doubted === 0n ? 0n : (pot * position.doubted) / call.doubted;
    }
  }
}

export interface CallTerms {
  readonly mint: Address;
  readonly payee: Address;
  readonly target: Grade;
  readonly deadline: number;
}

export async function callAddress(terms: CallTerms): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: CALL_PROGRAM,
    seeds: [
      'call',
      addressBytes(terms.mint),
      addressBytes(terms.payee),
      Uint8Array.of(programRank(terms.target)),
      getI64Encoder().encode(terms.deadline),
    ],
  });
  return pda;
}

export async function positionAddress(call: Address, owner: Address): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: CALL_PROGRAM,
    seeds: ['position', addressBytes(call), addressBytes(owner)],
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
    programAddress: CALL_PROGRAM,
    accounts,
    data: Uint8Array.from([...discriminator, ...fields.flatMap((bytes) => [...bytes])]),
  };
}

export function openInstruction(
  terms: CallTerms & { creator: Address; attestation: Address; call: Address },
): Instruction {
  return instruction(
    [
      { address: terms.creator, role: AccountRole.WRITABLE_SIGNER },
      { address: terms.attestation, role: AccountRole.READONLY },
      { address: terms.call, role: AccountRole.WRITABLE },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
    ],
    DISCRIMINATORS.open,
    addressBytes(terms.mint),
    addressBytes(terms.payee),
    Uint8Array.of(programRank(terms.target)),
    getI64Encoder().encode(terms.deadline),
  );
}

export function stakeInstruction(input: {
  owner: Address;
  call: Address;
  attestation: Address;
  position: Address;
  lamports: bigint;
  isBack: boolean;
}): Instruction {
  return instruction(
    [
      { address: input.owner, role: AccountRole.WRITABLE_SIGNER },
      { address: input.call, role: AccountRole.WRITABLE },
      { address: input.attestation, role: AccountRole.READONLY },
      { address: input.position, role: AccountRole.WRITABLE },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
    ],
    DISCRIMINATORS.stake,
    getU64Encoder().encode(input.lamports),
    Uint8Array.of(input.isBack ? 1 : 0),
  );
}

export function settleInstruction(input: {
  call: Address;
  attestation: Address;
  payee: Address;
}): Instruction {
  return instruction(
    [
      { address: input.call, role: AccountRole.WRITABLE },
      { address: input.attestation, role: AccountRole.READONLY },
      { address: input.payee, role: AccountRole.WRITABLE },
    ],
    DISCRIMINATORS.settle,
  );
}

export function collectInstruction(input: {
  owner: Address;
  call: Address;
  position: Address;
}): Instruction {
  return instruction(
    [
      { address: input.owner, role: AccountRole.WRITABLE_SIGNER },
      { address: input.call, role: AccountRole.WRITABLE },
      { address: input.position, role: AccountRole.WRITABLE },
    ],
    DISCRIMINATORS.collect,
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
export function callErrorMessage(error: unknown): string | undefined {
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

const EXACT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 9 });
/** For a wallet balance: cut, never rounded up, to what a person needs to see. */
const SHORT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3, roundingMode: 'trunc' });

export function formatSol(lamports: bigint, isShort = false): string {
  const whole = (lamports / LAMPORTS_PER_SOL).toString();
  const fraction = (lamports % LAMPORTS_PER_SOL).toString().padStart(9, '0');
  // A decimal string keeps every lamport; a float would round them.
  const decimal = [whole, fraction].join('.') as Intl.StringNumericLiteral;
  return `${(isShort ? SHORT : EXACT).format(decimal)} SOL`;
}
