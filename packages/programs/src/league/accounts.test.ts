import { address, getAddressEncoder } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import {
  BET_SIZE,
  decodeBet,
  decodeEntry,
  decodeSeason,
  ENTRY_SIZE,
  SEASON_SIZE,
} from './accounts.ts';

const SEASON = address('Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx');
const PLAYER = address('2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM');
const OTHER = address('7ThWmmKvpFHn7RPwYuYdPYy5SmuCoEHjWDae8ug2EE8x');
const HASH = 'ab'.repeat(32);
const STARTS = 1_800_000_000;
const ENDS = STARTS + 86_400;
const encode = (value: string) => getAddressEncoder().encode(address(value));

function seasonBytes(status: number, winner?: string): Uint8Array {
  const data = new Uint8Array(SEASON_SIZE);
  data.set([76, 67, 93, 156, 180, 157, 248, 47]);
  const view = new DataView(data.buffer);
  view.setUint32(8, 7, true);
  view.setBigUint64(12, 50_000_000n, true);
  view.setBigInt64(20, BigInt(STARTS), true);
  view.setBigInt64(28, BigInt(ENDS), true);
  view.setUint16(36, 1000, true);
  view.setUint16(38, 500, true);
  view.setUint16(40, 2000, true);
  view.setUint32(42, 2, true);
  view.setBigUint64(46, 100_000_000n, true);
  view.setBigUint64(54, 600_000_000n, true);
  view.setUint32(62, 3, true);
  view.setBigUint64(66, 600_000_000n, true);
  data[90] = status;
  if (winner !== undefined) {
    data.set(encode(winner), 91);
    data.fill(0xab, 123, 155);
  }
  return data;
}

describe('league accounts', () => {
  it('reads season accounts as the program lays them out', () => {
    expect(decodeSeason(SEASON, seasonBytes(0))).toMatchObject({
      id: 7,
      feeBps: 1000,
      rakeBps: 500,
      backerShareBps: 2000,
      entrants: 2,
      pot: 100_000_000n,
      staked: 600_000_000n,
      bets: 3,
      escrow: 600_000_000n,
      status: 'open',
      winner: undefined,
    });
    const settled = decodeSeason(SEASON, seasonBytes(1, PLAYER));
    expect(settled).toMatchObject({ status: 'settled', winner: PLAYER, resultSha256: HASH });
    expect(decodeSeason(SEASON, seasonBytes(3))).toBeUndefined();
    expect(decodeSeason(SEASON, seasonBytes(0).subarray(1))).toBeUndefined();
  });

  it('reads entry and bet accounts and rejects anything else', () => {
    const entry = new Uint8Array(ENTRY_SIZE);
    entry.set([63, 18, 152, 113, 215, 246, 221, 250]);
    entry.set(encode(SEASON), 8);
    entry.set(encode(PLAYER), 40);
    const entryView = new DataView(entry.buffer);
    entryView.setBigInt64(72, 1_800_000_060n, true);
    entryView.setBigUint64(80, 400n, true);
    entryView.setBigUint64(88, 750n, true);
    entryView.setUint32(96, 2, true);
    expect(decodeEntry(PLAYER, entry)).toStrictEqual({
      address: PLAYER,
      season: SEASON,
      player: PLAYER,
      joinedAt: 1_800_000_060,
      staked: 400n,
      weight: 750n,
      backers: 2,
    });
    expect(decodeEntry(PLAYER, seasonBytes(0))).toBeUndefined();

    const data = new Uint8Array(BET_SIZE);
    data.set([147, 23, 35, 59, 15, 75, 155, 32]);
    data.set(encode(SEASON), 8);
    data.set(encode(OTHER), 40);
    data.set(encode(PLAYER), 72);
    const view = new DataView(data.buffer);
    view.setBigUint64(104, 100n, true);
    view.setBigUint64(112, 150n, true);
    view.setBigInt64(120, BigInt(STARTS), true);
    expect(decodeBet(SEASON, data)).toStrictEqual({
      address: SEASON,
      season: SEASON,
      bettor: OTHER,
      agent: PLAYER,
      stake: 100n,
      weight: 150n,
      placedAt: STARTS,
    });
    expect(decodeBet(SEASON, entry)).toBeUndefined();
  });
});
