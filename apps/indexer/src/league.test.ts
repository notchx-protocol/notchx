import { createHash } from 'node:crypto';

import { address } from '@solana/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Entry, Receipt, Season } from '@notchx/programs';
import { openStore } from '@notchx/store';
import type { PriceObservation, Store } from '@notchx/store';

import { runLeague } from './league.ts';

import type { LeagueChain } from './league.ts';
import type { Instruction } from '@solana/kit';

const START = 1_800_000_000;
const END = START + 24 * 3600;
const HOUR = 3600;
const SEASON = address('ACUG6gCp4ZEiroBihrUzXXpbP7fj1V8FNtTNxFwq6sxG');
const ALICE = address('2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM');
const BOB = address('CF7U6aEtS5oLAmEkLqjr2HsCkQn5hpjV97Du7EYstVXi');
const CONFIG = { seasonHours: 24, entryFee: 50_000_000n, feeBps: 1000 };

// Discriminators from the league IDL.
const CREATE_SEASON = [38, 108, 29, 127, 60, 126, 101, 3];
const SETTLE = [175, 42, 185, 87, 144, 131, 102, 212];
const CANCEL = [232, 219, 223, 41, 219, 236, 220, 190];

const iso = (unix: number) => new Date(unix * 1000).toISOString();

function season(overrides: Partial<Season> = {}): Season {
  return {
    address: SEASON,
    id: 1,
    entryFee: CONFIG.entryFee,
    startsAt: START,
    endsAt: END,
    feeBps: CONFIG.feeBps,
    entrants: 2,
    pot: 2n * CONFIG.entryFee,
    status: 'open',
    winner: undefined,
    resultSha256: undefined,
    ...overrides,
  };
}

/** Alice makes three calls that go up; Bob makes one. */
const RECEIPTS: Receipt[] = [
  ...['m1', 'm2', 'm3'].map((mint) => ({
    address: address('Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx'),
    mint: mint as Receipt['mint'],
    caller: ALICE,
    grade: 'BBB' as const,
    runId: 1,
    postedAt: START + 600,
  })),
  {
    address: address('Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx'),
    mint: 'm1' as Receipt['mint'],
    caller: BOB,
    grade: 'BBB',
    runId: 1,
    postedAt: START + 600,
  },
];

const ENTRIES: Entry[] = [ALICE, BOB].map((player) => ({
  address: SEASON,
  season: SEASON,
  player,
  joinedAt: START,
}));

const PRICES: PriceObservation[] = ['m1', 'm2', 'm3'].flatMap((mint) =>
  [1, 1, 2].map((priceUsd, index) => ({
    address: mint,
    runId: index + 1,
    observedAt: iso(START + index * HOUR),
    priceUsd,
  })),
);

function chain(seasons: Season[], receipts = RECEIPTS): LeagueChain {
  return {
    seasons: () => Promise.resolve(seasons),
    entries: () => Promise.resolve(ENTRIES),
    receipts: () => Promise.resolve(receipts),
  };
}

const discriminator = (instruction: Instruction | undefined) => [
  ...(instruction?.data?.subarray(0, 8) ?? []),
];

describe('runLeague', () => {
  let store: Store;
  let send: ReturnType<typeof vi.fn<(instructions: readonly Instruction[]) => Promise<string>>>;

  beforeEach(() => {
    store = { ...openStore(':memory:'), priceObservations: () => PRICES };
    send = vi.fn(() => Promise.resolve('signature'));
  });

  const run = (seasons: Season[], now: number, receipts?: Receipt[]) =>
    runLeague({
      store,
      chain: chain(seasons, receipts),
      send,
      config: CONFIG,
      now: () => new Date(now * 1000),
    });

  it('opens the first season with the configured window and fee', async () => {
    await expect(run([], START)).resolves.toMatchObject({ opened: 1, scored: 0 });

    const [instruction] = send.mock.calls[0]?.[0] ?? [];
    expect(discriminator(instruction)).toStrictEqual(CREATE_SEASON);
    const view = new DataView(instruction?.data?.buffer ?? new ArrayBuffer(0));
    expect(view.getUint32(8, true)).toBe(1);
    expect(view.getBigUint64(12, true)).toBe(CONFIG.entryFee);
    expect(view.getBigInt64(28, true) - view.getBigInt64(20, true)).toBe(24n * 3600n);
  });

  it('scores a running season without touching Solana', async () => {
    await expect(run([season()], START + 3 * HOUR)).resolves.toMatchObject({
      scored: 1,
      settled: [],
      opened: null,
    });
    expect(send).not.toHaveBeenCalled();
    const stored = store.leagueSeason(1);
    expect(stored).toMatchObject({ status: 'open', final: false, signature: null });
    expect(JSON.parse(stored?.result ?? '{}')).toMatchObject({ winner: ALICE });
  });

  it('settles an ended season to the winner with the hash of the published scores', async () => {
    await expect(run([season()], END + 600)).resolves.toMatchObject({ settled: [1], opened: 2 });

    const settle = send.mock.calls[0]?.[0][0];
    expect(discriminator(settle)).toStrictEqual(SETTLE);
    expect(settle?.accounts?.[3]?.address).toBe(ALICE);
    const stored = store.leagueSeason(1);
    expect(stored).toMatchObject({ status: 'settled', winner: ALICE, final: true, pot: '0' });
    expect([...(settle?.data?.subarray(8) ?? [])]).toStrictEqual([
      ...Buffer.from(stored?.resultSha256 ?? '', 'hex'),
    ]);
    // Anyone can hash the published text and compare it with the hash on Solana.
    expect(
      createHash('sha256')
        .update(stored?.result ?? '')
        .digest('hex'),
    ).toBe(stored?.resultSha256);
    expect(discriminator(send.mock.calls[1]?.[0][0])).toStrictEqual(CREATE_SEASON);
  });

  it('cancels an ended season with no eligible entry, so every entry can refund', async () => {
    await expect(run([season()], END + 600, RECEIPTS.slice(2))).resolves.toMatchObject({
      cancelled: [1],
    });
    expect(discriminator(send.mock.calls[0]?.[0][0])).toStrictEqual(CANCEL);
    expect(store.leagueSeason(1)).toMatchObject({ status: 'refunding', final: true });
  });

  it('keeps a season open for the next run when settling fails, and never redoes a final one', async () => {
    send.mockRejectedValueOnce(new Error('RPC down'));
    await expect(run([season()], END + 600)).resolves.toMatchObject({ settled: [] });
    expect(store.leagueSeason(1)).toMatchObject({ status: 'open', final: false });

    await run([season()], END + HOUR);
    const settled = store.leagueSeason(1);
    expect(settled).toMatchObject({ final: true });
    send.mockClear();

    await run([season({ status: 'settled', winner: ALICE, pot: 0n })], END + 2 * HOUR);
    expect(
      send.mock.calls.flatMap((call) => call[0].map((instruction) => discriminator(instruction))),
    ).not.toContainEqual(SETTLE);
    expect(store.leagueSeason(1)?.result).toBe(settled?.result);
  });
});
