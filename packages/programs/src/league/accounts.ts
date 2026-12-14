import { getAddressDecoder } from '@solana/kit';

import { hasDiscriminator, toHex } from '../codec.ts';

import type { Address } from '@solana/kit';

/** Anchor account discriminators, from the program's IDL. */
const SEASON_ACCOUNT = [76, 67, 93, 156, 180, 157, 248, 47];
const ENTRY_ACCOUNT = [63, 18, 152, 113, 215, 246, 221, 250];
const BET_ACCOUNT = [147, 23, 35, 59, 15, 75, 155, 32];

/**
 * Discriminator, id, entry fee, start, end, fee, commission and backers' share, entrants, pot,
 * staked, bets, escrow, pool, winner weight, status, winner, hash, bump.
 */
export const SEASON_SIZE =
  8 + 4 + 8 + 8 + 8 + 2 + 2 + 2 + 4 + 8 + 8 + 4 + 8 + 8 + 8 + 1 + 32 + 32 + 1;
/** Discriminator, season, player, join time, staked, weight, backers, bump. */
export const ENTRY_SIZE = 8 + 32 + 32 + 8 + 8 + 8 + 4 + 1;
/** Discriminator, season, bettor, agent, stake, weight, time, bump. */
export const BET_SIZE = 8 + 32 + 32 + 32 + 8 + 8 + 8 + 1;
/** The season's address in an entry or a bet: clients list them with one memcmp. */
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
  /** NotchX's cut of the entry pot, in basis points. */
  readonly feeBps: number;
  /** NotchX's commission on what backers win, in basis points. */
  readonly rakeBps: number;
  /** The share of the winner's prize that goes to its backers, in basis points. */
  readonly backerShareBps: number;
  readonly entrants: number;
  /** Entry fees held, in lamports. */
  readonly pot: bigint;
  /** Every stake placed, in lamports. */
  readonly staked: bigint;
  readonly bets: number;
  /** Lamports held for bets. */
  readonly escrow: bigint;
  /** Set at settlement: what the winner's backers share on top of their stakes. */
  readonly pool: bigint;
  /** Set at settlement: the weight of the stakes on the winner; zero returns every stake. */
  readonly winnerWeight: bigint;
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
  /** Every stake on this agent, in lamports. */
  readonly staked: bigint;
  readonly weight: bigint;
  readonly backers: number;
}

export interface Bet {
  readonly address: Address;
  readonly season: Address;
  readonly bettor: Address;
  readonly agent: Address;
  /** Lamports. */
  readonly stake: bigint;
  readonly weight: bigint;
  /** Unix seconds. */
  readonly placedAt: number;
}

const NO_WINNER = '11111111111111111111111111111111';

const viewOf = (data: Uint8Array) => new DataView(data.buffer, data.byteOffset, data.byteLength);
const addressAt = (data: Uint8Array, offset: number) =>
  getAddressDecoder().decode(data.subarray(offset, offset + 32));

/** Reads a season account; anything else is undefined. */
export function decodeSeason(account: Address, data: Uint8Array): Season | undefined {
  const status = STATUSES[data[90] ?? -1];
  if (
    status === undefined ||
    data.length !== SEASON_SIZE ||
    !hasDiscriminator(data, SEASON_ACCOUNT)
  ) {
    return undefined;
  }
  const view = viewOf(data);
  const winner = addressAt(data, 91);
  const result = data.subarray(123, 155);
  return {
    address: account,
    id: view.getUint32(8, true),
    entryFee: view.getBigUint64(12, true),
    startsAt: Number(view.getBigInt64(20, true)),
    endsAt: Number(view.getBigInt64(28, true)),
    feeBps: view.getUint16(36, true),
    rakeBps: view.getUint16(38, true),
    backerShareBps: view.getUint16(40, true),
    entrants: view.getUint32(42, true),
    pot: view.getBigUint64(46, true),
    staked: view.getBigUint64(54, true),
    bets: view.getUint32(62, true),
    escrow: view.getBigUint64(66, true),
    pool: view.getBigUint64(74, true),
    winnerWeight: view.getBigUint64(82, true),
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
  const view = viewOf(data);
  return {
    address: account,
    season: addressAt(data, 8),
    player: addressAt(data, 40),
    joinedAt: Number(view.getBigInt64(72, true)),
    staked: view.getBigUint64(80, true),
    weight: view.getBigUint64(88, true),
    backers: view.getUint32(96, true),
  };
}

/** Reads a bet account; anything else is undefined. */
export function decodeBet(account: Address, data: Uint8Array): Bet | undefined {
  if (data.length !== BET_SIZE || !hasDiscriminator(data, BET_ACCOUNT)) {
    return undefined;
  }
  const view = viewOf(data);
  return {
    address: account,
    season: addressAt(data, 8),
    bettor: addressAt(data, 40),
    agent: addressAt(data, 72),
    stake: view.getBigUint64(104, true),
    weight: view.getBigUint64(112, true),
    placedAt: Number(view.getBigInt64(120, true)),
  };
}
