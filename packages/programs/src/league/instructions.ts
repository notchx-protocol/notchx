import { AccountRole } from '@solana/kit';

import { addressBytes, fromHex, SYSTEM_PROGRAM } from '../codec.ts';

import { LEAGUE_ADMIN, LEAGUE_PROGRAM, LEAGUE_TREASURY } from './constants.ts';

import type { AccountMeta, Address, Instruction, ReadonlyUint8Array } from '@solana/kit';

/** Anchor instruction discriminators, from the program's IDL. */
const INIT_CONFIG = [23, 235, 115, 232, 168, 96, 1, 231];
const CREATE_SEASON = [38, 108, 29, 127, 60, 126, 101, 3];
const JOIN = [206, 55, 2, 106, 113, 220, 17, 163];
const SETTLE = [175, 42, 185, 87, 144, 131, 102, 212];
const CANCEL = [232, 219, 223, 41, 219, 236, 220, 190];
const REFUND = [2, 96, 183, 251, 63, 208, 46, 46];
const PLACE_BET = [222, 62, 67, 220, 63, 166, 126, 33];
const CLOSE_BET = [185, 206, 13, 184, 176, 108, 140, 107];

/** Little-endian bytes of an integer field. */
function le(bits: 16 | 32 | 64, value: bigint | number): Uint8Array {
  const bytes = new Uint8Array(bits / 8);
  const view = new DataView(bytes.buffer);
  if (bits === 16) view.setUint16(0, Number(value), true);
  else if (bits === 32) view.setUint32(0, Number(value), true);
  else view.setBigInt64(0, BigInt(value), true);
  return bytes;
}

type Part = readonly number[] | ReadonlyUint8Array;

const data = (...parts: readonly Part[]) => Uint8Array.from(parts.flatMap((part) => [...part]));

const instruction = (accounts: readonly AccountMeta[], ...parts: readonly Part[]): Instruction => ({
  programAddress: LEAGUE_PROGRAM,
  accounts,
  data: data(...parts),
});

const { READONLY, READONLY_SIGNER, WRITABLE, WRITABLE_SIGNER } = AccountRole;

/** Sets up the config, once, from the NotchX wallet. */
export function initConfigInstruction(input: {
  config: Address;
  treasury: Address;
  rakeBps: number;
  backerShareBps: number;
}): Instruction {
  return instruction(
    [
      { address: LEAGUE_ADMIN, role: WRITABLE_SIGNER },
      { address: input.config, role: WRITABLE },
      { address: SYSTEM_PROGRAM, role: READONLY },
    ],
    INIT_CONFIG,
    addressBytes(input.treasury),
    le(16, input.rakeBps),
    le(16, input.backerShareBps),
  );
}

export function createSeasonInstruction(input: {
  config: Address;
  season: Address;
  id: number;
  entryFee: bigint;
  startsAt: number;
  endsAt: number;
  feeBps: number;
}): Instruction {
  return instruction(
    [
      { address: LEAGUE_ADMIN, role: WRITABLE_SIGNER },
      { address: input.config, role: READONLY },
      { address: input.season, role: WRITABLE },
      { address: SYSTEM_PROGRAM, role: READONLY },
    ],
    CREATE_SEASON,
    le(32, input.id),
    le(64, input.entryFee),
    le(64, input.startsAt),
    le(64, input.endsAt),
    le(16, input.feeBps),
  );
}

export function joinInstruction(input: {
  player: Address;
  season: Address;
  entry: Address;
}): Instruction {
  return instruction(
    [
      { address: input.player, role: WRITABLE_SIGNER },
      { address: input.season, role: WRITABLE },
      { address: input.entry, role: WRITABLE },
      { address: SYSTEM_PROGRAM, role: READONLY },
    ],
    JOIN,
  );
}

export function settleInstruction(input: {
  config: Address;
  season: Address;
  entry: Address;
  winner: Address;
  resultSha256: string;
}): Instruction {
  return instruction(
    [
      { address: LEAGUE_ADMIN, role: WRITABLE_SIGNER },
      { address: input.config, role: READONLY },
      { address: LEAGUE_TREASURY, role: WRITABLE },
      { address: input.season, role: WRITABLE },
      { address: input.entry, role: READONLY },
      { address: input.winner, role: WRITABLE },
    ],
    SETTLE,
    fromHex(input.resultSha256, 32),
  );
}

export function cancelInstruction(input: {
  config: Address;
  season: Address;
  resultSha256: string;
}): Instruction {
  return instruction(
    [
      { address: LEAGUE_ADMIN, role: READONLY_SIGNER },
      { address: input.config, role: READONLY },
      { address: input.season, role: WRITABLE },
    ],
    CANCEL,
    fromHex(input.resultSha256, 32),
  );
}

export function refundInstruction(input: {
  player: Address;
  season: Address;
  entry: Address;
}): Instruction {
  return instruction(
    [
      { address: input.player, role: WRITABLE_SIGNER },
      { address: input.season, role: WRITABLE },
      { address: input.entry, role: WRITABLE },
    ],
    REFUND,
  );
}

/** Backs the agent whose entry is `entry` with `stake` lamports. */
export function placeBetInstruction(input: {
  bettor: Address;
  season: Address;
  entry: Address;
  bet: Address;
  stake: bigint;
}): Instruction {
  return instruction(
    [
      { address: input.bettor, role: WRITABLE_SIGNER },
      { address: input.season, role: WRITABLE },
      { address: input.entry, role: WRITABLE },
      { address: input.bet, role: WRITABLE },
      { address: SYSTEM_PROGRAM, role: READONLY },
    ],
    PLACE_BET,
    le(64, input.stake),
  );
}

export function closeBetInstruction(input: {
  bettor: Address;
  season: Address;
  bet: Address;
}): Instruction {
  return instruction(
    [
      { address: input.bettor, role: WRITABLE_SIGNER },
      { address: input.season, role: WRITABLE },
      { address: input.bet, role: WRITABLE },
    ],
    CLOSE_BET,
  );
}
