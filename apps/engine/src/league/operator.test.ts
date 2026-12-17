import { createHash } from 'node:crypto';

import { address } from '@solana/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LEAGUE_RULES, seasonAddress } from '@notchx/programs';
import type { Entry, Receipt, Season } from '@notchx/programs';
import { openStore } from '@notchx/store';
import type { PriceObservation, Store } from '@notchx/store';

import { runLeague } from './operator.ts';

import type { LeagueChain } from './chain.ts';
import type { Instruction } from '@solana/kit';

// Before LEAGUE_RULES.from: scored from hourly prices.
const START = 1_797_000_000;
const END = START + 24 * 3600;
const HOUR = 3600;
/** Season 1's real address: the league forgets seasons stored under any other. */
const SEASON = await seasonAddress(1);
const ALICE = address('2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM');
const BOB = address('CF7U6aEtS5oLAmEkLqjr2HsCkQn5hpjV97Du7EYstVXi');
const CONFIG = {
  seasonHours: 24,
  entryFee: 50_000_000n,
  feeBps: 1000,
  rakeBps: 500,
  backerShareBps: 2000,
};

// Discriminators from the league IDL.
const INIT_CONFIG = [23, 235, 115, 232, 168, 96, 1, 231];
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
    rakeBps: CONFIG.rakeBps,
    backerShareBps: CONFIG.backerShareBps,
    entrants: 2,
    pot: 2n * CONFIG.entryFee,
    staked: 0n,
    bets: 0,
    escrow: 0n,
    pool: 0n,
    winnerWeight: 0n,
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
    takeProfitBps: null,
    stopLossBps: null,
  })),
  {
    address: address('Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx'),
    mint: 'm1' as Receipt['mint'],
    caller: BOB,
    grade: 'BBB',
    runId: 1,
    postedAt: START + 600,
    takeProfitBps: null,
    stopLossBps: null,
  },
];

const ENTRIES: Entry[] = [ALICE, BOB].map((player) => ({
  address: SEASON,
  season: SEASON,
  player,
  joinedAt: START,
  staked: 0n,
  weight: 0n,
  backers: 0,
}));

const PRICES: PriceObservation[] = ['m1', 'm2', 'm3'].flatMap((mint) =>
  [1, 1, 2].map((priceUsd, index) => ({
    address: mint,
    runId: index + 1,
    observedAt: iso(START + index * HOUR),
    priceUsd,
  })),
);

function chain(
  seasons: Season[],
  receipts = RECEIPTS,
  hasConfig = true,
  completeFrom = Infinity,
): LeagueChain {
  return {
    hasConfig: () => hasConfig,
    seasons: () => seasons,
    entries: () => ENTRIES,
    receipts: () => receipts,
    completeFrom: () => completeFrom,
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

  const run = (
    seasons: Season[],
    now: number,
    receipts?: Receipt[],
    hasConfig?: boolean,
    completeFrom?: number,
  ) =>
    runLeague({
      store,
      chain: chain(seasons, receipts, hasConfig, completeFrom),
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

  it('scores a season from LEAGUE_RULES.from on the 5-minute candles it recorded', async () => {
    const start = LEAGUE_RULES.from;
    for (const mint of ['m1', 'm2', 'm3']) {
      store.recordCandles(mint, '5m', 'pool', [
        { timestamp: start + 600, open: 1, high: 3, low: 1, close: 3, volume: 1 },
      ]);
    }
    const receipts = RECEIPTS.map((receipt) => ({ ...receipt, postedAt: start + 60 }));

    await run([season({ startsAt: start, endsAt: start + 24 * HOUR })], start + HOUR, receipts);

    // Three calls from 1 to 3 over ten stakes: +60%. Bob's one call is too few to win.
    expect(JSON.parse(store.leagueSeason(1)?.result ?? '{}')).toMatchObject({
      rules: { slots: 10 },
      winner: ALICE,
      standings: [
        { player: ALICE, pricedCalls: 3, average: 60 },
        { player: BOB, pricedCalls: 1, average: 20, eligible: false },
      ],
    });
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

  it('opens the next season once bets close, while the last one still runs', async () => {
    await expect(run([season()], START + 11 * HOUR)).resolves.toMatchObject({ opened: null });
    await expect(run([season()], START + 13 * HOUR)).resolves.toMatchObject({
      settled: [],
      opened: 2,
    });
    // Stored at once, before the chain index reads the new account.
    expect(store.leagueSeason(2)).toMatchObject({
      status: 'open',
      startsAt: START + 13 * HOUR,
      endsAt: START + 37 * HOUR,
      entrants: 0,
      final: false,
    });
  });

  it('settles an ended season to the winner with the hash of the published scores', async () => {
    await expect(run([season()], END + 600)).resolves.toMatchObject({ settled: [1], opened: 2 });

    const settle = send.mock.calls[0]?.[0][0];
    expect(discriminator(settle)).toStrictEqual(SETTLE);
    expect(settle?.accounts?.[5]?.address).toBe(ALICE);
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

  it('settles only once a full snapshot that started after the end vouches for the index', async () => {
    // The last complete snapshot started before the end: a call or entry may be missing.
    await run([season()], END + 600, RECEIPTS, true, (END + 30) * 1000);
    expect(send.mock.calls.map((call) => discriminator(call[0][0]))).not.toContainEqual(SETTLE);
    expect(store.leagueSeason(1)).toMatchObject({ status: 'open', final: false });

    await expect(
      run([season()], END + HOUR, RECEIPTS, true, (END + 300) * 1000),
    ).resolves.toMatchObject({ settled: [1] });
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

  it('creates the arena config before its first season', async () => {
    await expect(run([], START, RECEIPTS, false)).resolves.toMatchObject({ opened: 1 });
    const sent = send.mock.calls.map((call) => discriminator(call[0][0]));
    expect(sent).toStrictEqual([INIT_CONFIG, CREATE_SEASON]);
    const data = send.mock.calls[0]?.[0][0]?.data ?? new Uint8Array();
    const view = new DataView(data.buffer, data.byteOffset);
    expect([view.getUint16(40, true), view.getUint16(42, true)]).toStrictEqual([500, 2000]);
  });

  it('opens no season while the config cannot be created', async () => {
    send.mockRejectedValueOnce(new Error('RPC down'));
    await expect(run([], START, RECEIPTS, false)).resolves.toMatchObject({ opened: null });
    expect(send).toHaveBeenCalledOnce();
  });

  it('forgets seasons stored under another program', async () => {
    await run([season()], START + HOUR);
    store.saveLeagueSeason({
      id: 2,
      address: 'a season of the old program',
      status: 'open',
      entryFee: '1',
      startsAt: START,
      endsAt: END,
      feeBps: 0,
      entrants: 0,
      pot: '0',
      winner: null,
      result: '{}',
      resultSha256: '',
      final: false,
      signature: null,
      scoredAt: iso(START),
    });
    await run([season()], START + 2 * HOUR);
    expect(store.leagueSeason(2)).toBeUndefined();
    expect(store.leagueSeason(1)).toBeDefined();
  });
});
