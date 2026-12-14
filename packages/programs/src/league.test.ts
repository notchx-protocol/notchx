import { address, getAddressEncoder } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import {
  cancelInstruction,
  createSeasonInstruction,
  decodeEntry,
  decodeSeason,
  ENTRY_SIZE,
  joinInstruction,
  LEAGUE_ADMIN,
  leagueErrorMessage,
  SEASON_SIZE,
  settleInstruction,
} from './league.ts';

const SEASON = address('Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx');
const PLAYER = address('2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM');
const HASH = 'ab'.repeat(32);

function seasonBytes(status: number, winner?: string): Uint8Array {
  const data = new Uint8Array(SEASON_SIZE);
  data.set([76, 67, 93, 156, 180, 157, 248, 47]);
  const view = new DataView(data.buffer);
  view.setUint32(8, 7, true);
  view.setBigUint64(12, 50_000_000n, true);
  view.setBigInt64(20, 1_800_000_000n, true);
  view.setBigInt64(28, 1_800_086_400n, true);
  view.setUint16(36, 1000, true);
  view.setUint32(38, 2, true);
  view.setBigUint64(42, 100_000_000n, true);
  data[50] = status;
  if (winner !== undefined) {
    data.set(getAddressEncoder().encode(address(winner)), 51);
    data.fill(0xab, 83, 115);
  }
  return data;
}

describe('league program client', () => {
  it('reads season accounts as the program lays them out', () => {
    expect(decodeSeason(SEASON, seasonBytes(0))).toStrictEqual({
      address: SEASON,
      id: 7,
      entryFee: 50_000_000n,
      startsAt: 1_800_000_000,
      endsAt: 1_800_086_400,
      feeBps: 1000,
      entrants: 2,
      pot: 100_000_000n,
      status: 'open',
      winner: undefined,
      resultSha256: undefined,
    });
    const settled = decodeSeason(SEASON, seasonBytes(1, PLAYER));
    expect(settled).toMatchObject({ status: 'settled', winner: PLAYER, resultSha256: HASH });
    expect(decodeSeason(SEASON, seasonBytes(3))).toBeUndefined();
    expect(decodeSeason(SEASON, seasonBytes(0).subarray(1))).toBeUndefined();
    expect(decodeSeason(SEASON, seasonBytes(0).fill(0, 0, 1))).toBeUndefined();
  });

  it('reads entry accounts and rejects anything else', () => {
    const data = new Uint8Array(ENTRY_SIZE);
    data.set([63, 18, 152, 113, 215, 246, 221, 250]);
    data.set(getAddressEncoder().encode(SEASON), 8);
    data.set(getAddressEncoder().encode(PLAYER), 40);
    new DataView(data.buffer).setBigInt64(72, 1_800_000_060n, true);
    expect(decodeEntry(PLAYER, data)).toStrictEqual({
      address: PLAYER,
      season: SEASON,
      player: PLAYER,
      joinedAt: 1_800_000_060,
    });
    expect(decodeEntry(PLAYER, seasonBytes(0))).toBeUndefined();
  });

  it('encodes instructions as the IDL does', () => {
    const create = createSeasonInstruction({
      season: SEASON,
      id: 7,
      entryFee: 50_000_000n,
      startsAt: 1_800_000_000,
      endsAt: 1_800_086_400,
      feeBps: 1000,
    });
    expect(create.data).toHaveLength(8 + 4 + 8 + 8 + 8 + 2);
    expect(create.data?.subarray(0, 8)).toStrictEqual(
      Uint8Array.of(38, 108, 29, 127, 60, 126, 101, 3),
    );
    expect(create.accounts?.[0]?.address).toBe(LEAGUE_ADMIN);

    const join = joinInstruction({ player: PLAYER, season: SEASON, entry: SEASON });
    expect(join.data).toStrictEqual(Uint8Array.of(206, 55, 2, 106, 113, 220, 17, 163));

    const settle = settleInstruction({
      season: SEASON,
      entry: SEASON,
      winner: PLAYER,
      resultSha256: HASH,
    });
    expect(settle.data?.subarray(8)).toStrictEqual(new Uint8Array(32).fill(0xab));
    expect(() => cancelInstruction({ season: SEASON, resultSha256: 'AB'.repeat(32) })).toThrow();
  });

  it('explains the errors a player can hit', () => {
    expect(leagueErrorMessage({ InstructionError: [0, { Custom: 6002 }] })).toBe(
      'This season no longer takes entries.',
    );
    expect(leagueErrorMessage(new Error('custom program error: 0x0'))).toBe(
      'This wallet is already in this season.',
    );
    expect(leagueErrorMessage(new Error('boom'))).toBeUndefined();
  });
});
