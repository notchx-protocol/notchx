import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { BET_SIZE, NOTCHX_SEEDS, seasonAddress } from '@notchx/programs';
import { openStore } from '@notchx/store';
import type { Store } from '@notchx/store';

import { createApp } from '../../src/app.ts';

const MINT = '2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM';
const ALICE = '7ThWmmKvpFHn7RPwYuYdPYy5SmuCoEHjWDae8ug2EE8x';
const BOB = 'Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx';
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

/** A base58 address's 32 bytes. */
function encode(value: string): Uint8Array {
  let number = 0n;
  for (const digit of value) {
    number = number * 58n + BigInt(BASE58.indexOf(digit));
  }
  const bytes = new Uint8Array(32);
  for (let index = 31; index >= 0; index -= 1) {
    bytes[index] = Number(number & 0xffn);
    number >>= 8n;
  }
  return bytes;
}

function receiptBytes(caller: string, postedAt: bigint): Uint8Array {
  const data = new Uint8Array(86);
  data.set([39, 154, 73, 106, 80, 102, 145, 153]);
  data.set(encode(MINT), 8);
  data.set(encode(caller), 40);
  data[72] = 5;
  const view = new DataView(data.buffer);
  view.setUint32(73, 35, true);
  view.setBigInt64(77, postedAt, true);
  return data;
}

function entryBytes(season: string, player: string, staked: bigint): Uint8Array {
  const data = new Uint8Array(101);
  data.set([63, 18, 152, 113, 215, 246, 221, 250]);
  data.set(encode(season), 8);
  data.set(encode(player), 40);
  const view = new DataView(data.buffer);
  view.setBigInt64(72, 1_800_000_000n, true);
  view.setBigUint64(80, staked, true);
  view.setBigUint64(88, staked * 2n, true);
  view.setUint32(96, staked > 0n ? 1 : 0, true);
  return data;
}

/** A bet on Bob. */
function betBytes(season: string, bettor: string, stake: bigint): Uint8Array {
  const data = new Uint8Array(BET_SIZE);
  data.set([147, 23, 35, 59, 15, 75, 155, 32]);
  data.set(encode(season), 8);
  data.set(encode(bettor), 40);
  data.set(encode(BOB), 72);
  const view = new DataView(data.buffer);
  view.setBigUint64(104, stake, true);
  view.setBigUint64(112, stake, true);
  view.setBigInt64(120, 1_800_000_000n, true);
  return data;
}

describe('chain api', () => {
  let directory: string;
  let store: Store;
  let app: ReturnType<typeof createApp>;

  /** Writes rows the way apps/chain does. */
  function index(rows: readonly (readonly [string, string, Uint8Array])[], syncedAt?: number) {
    const database = new DatabaseSync(path.join(directory, 'notchx.db'));
    for (const [account, kind, data] of rows) {
      database
        .prepare(
          'INSERT INTO chain_accounts (address, program, kind, data, slot, seen_at) VALUES (?, ?, ?, ?, 1, 1)',
        )
        .run(account, 'program', kind, data);
    }
    if (syncedAt !== undefined) {
      database.prepare('INSERT INTO chain_sync (id, synced_at) VALUES (1, ?)').run(syncedAt);
    }
    database.close();
  }

  beforeEach(() => {
    directory = mkdtempSync(path.join(tmpdir(), 'notchx-chain-'));
    store = openStore(path.join(directory, 'notchx.db'));
    app = createApp({ store, corsOrigins: [] });
  });

  afterEach(() => {
    store.close();
    rmSync(directory, { recursive: true });
  });

  it('serves receipts newest first, by mint or by caller', async () => {
    index(
      [
        ['r1', 'receipt', receiptBytes(ALICE, 1_800_000_000n)],
        ['r2', 'receipt', receiptBytes(BOB, 1_800_000_600n)],
      ],
      Date.UTC(2027, 0, 1),
    );
    const allResponse = await app.request('/v1/receipts');
    const all = (await allResponse.json()) as {
      syncedAt: string;
      receipts: { address: string; grade: string }[];
    };
    expect(all.syncedAt).toBe('2027-01-01T00:00:00.000Z');
    expect(all.receipts.map((receipt) => receipt.address)).toStrictEqual(['r2', 'r1']);

    const aliceResponse = await app.request(`/v1/receipts?caller=${ALICE}`);
    const alice = (await aliceResponse.json()) as {
      receipts: { caller: string }[];
    };
    expect(alice.receipts).toMatchObject([{ caller: ALICE }]);
    const invalid = await app.request('/v1/receipts?mint=not-an-address');
    expect(invalid.status).toBe(400);
  });

  it('pages receipts with a cursor that new receipts do not move', async () => {
    const [first, second, third, fourth] = ['A', 'B', 'C', 'D'].map((key) => key.padEnd(32, '1'));
    index([
      [first ?? '', 'receipt', receiptBytes(ALICE, 1_800_000_000n)],
      [second ?? '', 'receipt', receiptBytes(BOB, 1_800_000_000n)],
      [third ?? '', 'receipt', receiptBytes(ALICE, 1_800_000_600n)],
    ]);
    const read = async (query: string) => {
      const response = await app.request(`/v1/receipts?${query}`);
      const body = (await response.json()) as {
        receipts: { address: string }[];
        next: string | null;
      };
      return { addresses: body.receipts.map((receipt) => receipt.address), next: body.next };
    };

    expect(await read('limit=2')).toStrictEqual({ addresses: [third, first], next: first });
    index([[fourth ?? '', 'receipt', receiptBytes(BOB, 1_800_001_200n)]]);
    expect(await read(`limit=2&before=${first ?? ''}`)).toStrictEqual({
      addresses: [second],
      next: null,
    });
    expect(await read('limit=4')).toStrictEqual({
      addresses: [fourth, third, first, second],
      next: null,
    });

    const unknownCursor = await app.request(`/v1/receipts?before=${MINT}`);
    expect(unknownCursor.status).toBe(400);
    const tooMany = await app.request('/v1/receipts?limit=201');
    expect(tooMany.status).toBe(400);
  });

  it("serves a season's entries, most backed first, before the first snapshot too", async () => {
    const season = await seasonAddress(1);
    const [notchx = ''] = NOTCHX_SEEDS;
    index([
      ['e1', 'entry', entryBytes(season, ALICE, 0n)],
      ['e2', 'entry', entryBytes(season, BOB, 300_000_000n)],
      ['e3', 'entry', entryBytes(await seasonAddress(2), BOB, 1n)],
      // NotchX's bet on Bob counts apart; another wallet's, or one in another season, does not.
      ['b1', 'bet', betBytes(season, notchx, 200_000_000n)],
      ['b2', 'bet', betBytes(season, ALICE, 100_000_000n)],
      ['b3', 'bet', betBytes(await seasonAddress(2), notchx, 1n)],
    ]);
    const bookResponse = await app.request('/v1/league/1/book');
    const book = (await bookResponse.json()) as {
      syncedAt: string | null;
      season: string;
      entries: { address: string; staked: string; weight: string; backers: number }[];
    };
    expect(book.syncedAt).toBeNull();
    expect(book.season).toBe(season);
    expect(book.entries).toStrictEqual([
      expect.objectContaining({
        address: 'e2',
        staked: '300000000',
        weight: '600000000',
        backers: 1,
        notchxStaked: '200000000',
        notchxBets: 1,
      }),
      expect.objectContaining({ address: 'e1', staked: '0', backers: 0, notchxStaked: '0' }),
    ]);
    const missing = await app.request('/v1/league/0/book');
    expect(missing.status).toBe(404);
  });

  it('lists the agents that joined an open season since its last score, and races them', async () => {
    const season = await seasonAddress(1);
    const result = JSON.stringify({
      standings: [
        {
          rank: 1,
          player: ALICE,
          joinedAt: 1_800_000_000,
          calls: [],
          pricedCalls: 0,
          average: null,
          eligible: false,
        },
      ],
    });
    store.saveLeagueSeason({
      id: 1,
      address: season,
      status: 'open',
      entryFee: '50000000',
      startsAt: 1_800_000_000,
      endsAt: 1_800_086_400,
      feeBps: 1000,
      entrants: 1,
      pot: '50000000',
      winner: null,
      result,
      resultSha256: 'hash',
      final: false,
      signature: null,
      scoredAt: '2027-01-15T08:00:00.000Z',
    });
    index([
      ['e1', 'entry', entryBytes(season, ALICE, 0n)],
      ['e2', 'entry', entryBytes(season, BOB, 0n)],
      ['r1', 'receipt', receiptBytes(ALICE, 1_800_000_600n)],
    ]);
    const listResponse = await app.request('/v1/league');
    const list = (await listResponse.json()) as {
      seasons: { standings: { rank: number; player: string; calls: number }[] }[];
    };
    expect(list.seasons[0]?.standings).toMatchObject([
      { rank: 1, player: ALICE, calls: 0 },
      { rank: 2, player: BOB, calls: 0, average: null, eligible: false },
    ]);
    const detailResponse = await app.request('/v1/league/1');
    const detail = (await detailResponse.json()) as {
      season: { standings: { player: string; calls: unknown[] }[] };
    };
    expect(detail.season.standings.map(({ player }) => player)).toStrictEqual([ALICE, BOB]);
    // The published result stays the exact text NotchX hashed.
    const published = await app.request('/v1/league/1/result');
    await expect(published.text()).resolves.toBe(result);
    // Without a priced run yet, every agent is still at the start line.
    const raceResponse = await app.request('/v1/league/1/race');
    await expect(raceResponse.json()).resolves.toMatchObject({
      season: { id: 1, startsAt: 1_800_000_000, lockAt: 1_800_043_200, endsAt: 1_800_086_400 },
      series: [
        { player: ALICE, points: [{ at: 1_800_000_000, average: 0 }], calls: [1_800_000_600] },
        { player: BOB, points: [{ at: 1_800_000_000, average: 0 }], calls: [] },
      ],
    });
    const missing = await app.request('/v1/league/9/race');
    expect(missing.status).toBe(404);

    // The season starts after LEAGUE_RULES.from: it is scored from 5-minute candles, the first
    // one opening five minutes after the call.
    store.recordCandles(MINT, '5m', 'pool', [
      { timestamp: 1_800_000_900, open: 1, high: 1.5, low: 1, close: 1.5, volume: 1 },
      { timestamp: 1_800_001_200, open: 1.5, high: 2, low: 1.5, close: 2, volume: 1 },
    ]);
    const raced = await app.request('/v1/league/1/race');
    await expect(raced.json()).resolves.toMatchObject({
      series: [
        {
          player: ALICE,
          // +50% then +100% on one of ten stakes.
          points: [
            { at: 1_800_000_000, average: 0 },
            { at: 1_800_001_200, average: 5 },
            { at: 1_800_001_500, average: 10 },
          ],
        },
        { player: BOB },
      ],
    });
    const calls = await app.request(`/v1/league/1/calls/${ALICE}`);
    await expect(calls.json()).resolves.toMatchObject({
      season: 1,
      player: ALICE,
      calls: [
        {
          mint: MINT,
          entry: { at: 1_800_000_900, priceUsd: 1 },
          exitBy: 'end',
          points: [
            { at: 1_800_000_900, change: 0 },
            { at: 1_800_001_200, change: 50 },
            { at: 1_800_001_500, change: 100 },
          ],
        },
      ],
    });
    for (const path of [`/v1/league/1/calls/${MINT}`, '/v1/league/1/calls/nobody']) {
      // eslint-disable-next-line no-await-in-loop -- two requests, one after the other.
      const unknown = await app.request(path);
      expect(unknown.status).toBe(404);
    }
  });
});
