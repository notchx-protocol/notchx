import { AccountRole, address, getAddressDecoder, getProgramDerivedAddress } from '@solana/kit';

import {
  addressBytes,
  customErrorCode,
  fromHex,
  hasDiscriminator,
  SYSTEM_PROGRAM,
  toHex,
} from './codec.ts';

import type { Address, Instruction } from '@solana/kit';

/** The NotchX league program on devnet (programs/notchx-league). */
export const LEAGUE_PROGRAM = address('CdLWH5XEKZRSgAaMf38qrfEHR3EjDJuMzJhUPCpGH7KJ');
/** The only wallet that opens and settles seasons. */
export const LEAGUE_ADMIN = address('7ThWmmKvpFHn7RPwYuYdPYy5SmuCoEHjWDae8ug2EE8x');
/** How long NotchX has to settle after a season ends; then every entry can take its fee back. */
export const SETTLE_WINDOW_SECONDS = 3 * 24 * 60 * 60;

/** Anchor discriminators, from the program's IDL. */
const SEASON_ACCOUNT = [76, 67, 93, 156, 180, 157, 248, 47];
const ENTRY_ACCOUNT = [63, 18, 152, 113, 215, 246, 221, 250];
const CREATE_SEASON = [38, 108, 29, 127, 60, 126, 101, 3];
const JOIN = [206, 55, 2, 106, 113, 220, 17, 163];
const SETTLE = [175, 42, 185, 87, 144, 131, 102, 212];
const CANCEL = [232, 219, 223, 41, 219, 236, 220, 190];
const REFUND = [2, 96, 183, 251, 63, 208, 46, 46];

/** Discriminator, id, fee, start, end, fee share, entrants, pot, status, winner, hash, bump. */
export const SEASON_SIZE = 8 + 4 + 8 + 8 + 8 + 2 + 4 + 8 + 1 + 32 + 32 + 1;
/** Discriminator, season, player, join time and bump. */
export const ENTRY_SIZE = 8 + 32 + 32 + 8 + 1;
/** The season's address in an entry: clients list a season's entries with one memcmp. */
export const ENTRY_SEASON_OFFSET = 8;

const STATUSES = ['open', 'settled', 'refunding'] as const;
export type SeasonStatus = (typeof STATUSES)[number];

export interface Season {
  readonly address: Address;
  readonly id: number;
  /** Lamports. */
  readonly entryFee: bigint;
  /** Unix seconds. */
  readonly startsAt: number;
  readonly endsAt: number;
  readonly feeBps: number;
  readonly entrants: number;
  /** Lamports held for the season, on top of the account's rent. */
  readonly pot: bigint;
  readonly status: SeasonStatus;
  /** Undefined until the season is settled. */
  readonly winner: Address | undefined;
  /** Hex SHA-256 of the published scores, undefined until settled or cancelled. */
  readonly resultSha256: string | undefined;
}

export interface Entry {
  readonly address: Address;
  readonly season: Address;
  readonly player: Address;
  /** Unix seconds: only receipts posted from then count. */
  readonly joinedAt: number;
}

const NO_WINNER = '11111111111111111111111111111111';

/** Reads a season account; anything else is undefined. */
export function decodeSeason(account: Address, data: Uint8Array): Season | undefined {
  const status = STATUSES[data[50] ?? -1];
  if (
    status === undefined ||
    data.length !== SEASON_SIZE ||
    !hasDiscriminator(data, SEASON_ACCOUNT)
  ) {
    return undefined;
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const winner = getAddressDecoder().decode(data.subarray(51, 83));
  const result = data.subarray(83, 115);
  return {
    address: account,
    id: view.getUint32(8, true),
    entryFee: view.getBigUint64(12, true),
    startsAt: Number(view.getBigInt64(20, true)),
    endsAt: Number(view.getBigInt64(28, true)),
    feeBps: view.getUint16(36, true),
    entrants: view.getUint32(38, true),
    pot: view.getBigUint64(42, true),
    status,
    winner: winner === NO_WINNER ? undefined : winner,
    resultSha256: result.every((byte) => byte === 0) ? undefined : toHex(result),
  };
}

/** Reads an entry account; anything else is undefined. */
export function decodeEntry(account: Address, data: Uint8Array): Entry | undefined {
  if (data.length !== ENTRY_SIZE || !hasDiscriminator(data, ENTRY_ACCOUNT)) {
    return undefined;
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const decoder = getAddressDecoder();
  return {
    address: account,
    season: decoder.decode(data.subarray(8, 40)),
    player: decoder.decode(data.subarray(40, 72)),
    joinedAt: Number(view.getBigInt64(72, true)),
  };
}

export async function seasonAddress(id: number): Promise<Address> {
  const seed = new Uint8Array(4);
  new DataView(seed.buffer).setUint32(0, id, true);
  const [pda] = await getProgramDerivedAddress({
    programAddress: LEAGUE_PROGRAM,
    seeds: ['season', seed],
  });
  return pda;
}

export async function entryAddress(season: Address, player: Address): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: LEAGUE_PROGRAM,
    seeds: ['entry', addressBytes(season), addressBytes(player)],
  });
  return pda;
}

/** Little-endian bytes of an integer field. */
function le(bits: 16 | 32 | 64, value: bigint | number): Uint8Array {
  const bytes = new Uint8Array(bits / 8);
  const view = new DataView(bytes.buffer);
  if (bits === 16) view.setUint16(0, Number(value), true);
  else if (bits === 32) view.setUint32(0, Number(value), true);
  else view.setBigInt64(0, BigInt(value), true);
  return bytes;
}

const data = (...parts: readonly (readonly number[] | Uint8Array)[]) =>
  Uint8Array.from(parts.flatMap((part) => [...part]));

export function createSeasonInstruction(input: {
  season: Address;
  id: number;
  entryFee: bigint;
  startsAt: number;
  endsAt: number;
  feeBps: number;
}): Instruction {
  return {
    programAddress: LEAGUE_PROGRAM,
    accounts: [
      { address: LEAGUE_ADMIN, role: AccountRole.WRITABLE_SIGNER },
      { address: input.season, role: AccountRole.WRITABLE },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
    ],
    data: data(
      CREATE_SEASON,
      le(32, input.id),
      le(64, input.entryFee),
      le(64, input.startsAt),
      le(64, input.endsAt),
      le(16, input.feeBps),
    ),
  };
}

export function joinInstruction(input: {
  player: Address;
  season: Address;
  entry: Address;
}): Instruction {
  return {
    programAddress: LEAGUE_PROGRAM,
    accounts: [
      { address: input.player, role: AccountRole.WRITABLE_SIGNER },
      { address: input.season, role: AccountRole.WRITABLE },
      { address: input.entry, role: AccountRole.WRITABLE },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
    ],
    data: data(JOIN),
  };
}

export function settleInstruction(input: {
  season: Address;
  entry: Address;
  winner: Address;
  resultSha256: string;
}): Instruction {
  return {
    programAddress: LEAGUE_PROGRAM,
    accounts: [
      { address: LEAGUE_ADMIN, role: AccountRole.WRITABLE_SIGNER },
      { address: input.season, role: AccountRole.WRITABLE },
      { address: input.entry, role: AccountRole.READONLY },
      { address: input.winner, role: AccountRole.WRITABLE },
    ],
    data: data(SETTLE, fromHex(input.resultSha256, 32)),
  };
}

export function cancelInstruction(input: { season: Address; resultSha256: string }): Instruction {
  return {
    programAddress: LEAGUE_PROGRAM,
    accounts: [
      { address: LEAGUE_ADMIN, role: AccountRole.READONLY_SIGNER },
      { address: input.season, role: AccountRole.WRITABLE },
    ],
    data: data(CANCEL, fromHex(input.resultSha256, 32)),
  };
}

export function refundInstruction(input: {
  player: Address;
  season: Address;
  entry: Address;
}): Instruction {
  return {
    programAddress: LEAGUE_PROGRAM,
    accounts: [
      { address: input.player, role: AccountRole.WRITABLE_SIGNER },
      { address: input.season, role: AccountRole.WRITABLE },
      { address: input.entry, role: AccountRole.WRITABLE },
    ],
    data: data(REFUND),
  };
}

/** By custom error code: the system program's "already in use", then the program's own. */
const ERROR_MESSAGES = new Map([
  [0, 'This wallet is already in this season.'],
  [1, 'Not enough SOL for the entry fee. Get devnet SOL from the faucet.'],
  [6000, 'Only the NotchX wallet can do this.'],
  [6002, 'This season no longer takes entries.'],
  [6004, 'This season does not refund entries.'],
]);

/** A readable message for a league error in a failed transaction, from any layer. */
export function leagueErrorMessage(error: unknown): string | undefined {
  const code = customErrorCode(error);
  return code === undefined ? undefined : ERROR_MESSAGES.get(code);
}
