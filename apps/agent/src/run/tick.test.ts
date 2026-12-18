import { describe, expect, it } from 'vitest';

import type { Receipt, Season } from '@notchx/programs';

import { callsDue, tick } from './tick.ts';
import { Trace } from './trace.ts';

import type { Check, NotchxApi, RatedToken } from '../clients/api.ts';
import type { AgentChain } from '../clients/chain.ts';
import type { Strategy } from './strategy.ts';
import type { Address } from '@solana/kit';

const NOW = new Date('2026-12-14T12:00:00Z');
const NOW_SECONDS = NOW.getTime() / 1000;
const SEASON = '8pJZ8KJvWB98EkDKeYYWJEnr46sznxxM33AAAoLFXvaA' as Address;
const PLAYER = '7ThWmmKvpFHn7RPwYuYdPYy5SmuCoEHjWDae8ug2EE8x' as Address;
const [UP, STEADY, FAILS, LATE, RISKY] = [
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY2SVDcs5f8Zz8rs',
  'So11111111111111111111111111111111111111112',
  'Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx',
  '22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG',
] as const;

function rated(address: string, grade: RatedToken['grade'], change: number): RatedToken {
  const market = {
    priceUsd: 1,
    priceChangePercent24h: change,
    fdvUsd: 2e6,
    reserveUsd: 5e5,
    volumeUsd24h: 1e5,
  };
  const risk = {
    mintAuthority: 'revoked',
    freezeAuthority: 'revoked',
    top10HolderPercent: 40,
    poolAgeDays: 30,
    turnover: 0.2,
    dailyVolatility: 0.1,
  };
  return { address, symbol: address.slice(0, 4), grade, score: 75, runId: 9, market, risk };
}

const RATINGS = [
  rated(UP, 'A', 30),
  rated(FAILS, 'AA', 20),
  rated(STEADY, 'BBB', 5),
  rated(LATE, 'A', 1),
  rated(RISKY, 'CCC', 80),
];

const season = (overrides: Partial<Season> = {}): Season => ({
  address: SEASON,
  id: 3,
  entryFee: 50_000_000n,
  // Bets close in an hour, so every call is due now.
  startsAt: NOW_SECONDS - 8 * 3600,
  endsAt: NOW_SECONDS + 10 * 3600,
  feeBps: 1000,
  rakeBps: 500,
  backerShareBps: 2000,
  entrants: 2,
  pot: 100_000_000n,
  staked: 0n,
  bets: 0,
  escrow: 0n,
  pool: 0n,
  winnerWeight: 0n,
  status: 'open',
  winner: undefined,
  resultSha256: undefined,
  ...overrides,
});

interface World {
  readonly season?: Season;
  readonly asOf?: string;
  readonly joinedAt?: number;
  readonly receipts?: readonly Pick<Receipt, 'mint' | 'postedAt'>[];
  readonly balance?: bigint;
  readonly failApi?: boolean;
  /** What the first call fails with. */
  readonly callError?: Error;
}

function setup(world: World = {}) {
  const trace = new Trace();
  const sent: string[] = [];
  const calls: { takeProfitBps: number; stopLossBps: number }[] = [];
  const api: NotchxApi = {
    seasons: () =>
      world.failApi === true
        ? Promise.reject(new Error('https://api.test/v1/league answered 503'))
        : Promise.resolve({
            data: [{ id: 3, address: SEASON }],
            cite: trace.cite('api', '/v1/league'),
          }),
    ratings: () =>
      Promise.resolve({
        data: { run: { id: 9, asOf: world.asOf ?? '2026-12-14T11:50:00Z' }, ratings: RATINGS },
        cite: trace.cite('api', '/v1/ratings'),
      }),
    check: (address) => {
      const data: Check =
        address === FAILS
          ? { verdict: 'fail', reasons: ['not_in_latest_run'], attestation: null }
          : { verdict: 'pass', reasons: [], attestation: { address: 'att' } };
      return Promise.resolve({ data, cite: trace.cite('api', `/v1/check/${address}`) });
    },
  };
  const chain: AgentChain = {
    player: PLAYER,
    season: () =>
      Promise.resolve({ data: world.season ?? season(), cite: trace.cite('solana', 'season') }),
    entry: () =>
      Promise.resolve({
        data:
          world.joinedAt === undefined
            ? undefined
            : {
                address: PLAYER,
                season: SEASON,
                player: PLAYER,
                joinedAt: world.joinedAt,
                staked: 0n,
                weight: 0n,
                backers: 0,
              },
        cite: trace.cite('solana', 'entry'),
      }),
    receipts: () =>
      Promise.resolve({
        data: (world.receipts ?? []).map((receipt) => ({
          ...receipt,
          address: PLAYER,
          caller: PLAYER,
          grade: 'A' as const,
          takeProfitBps: null,
          stopLossBps: null,
          runId: 1,
        })),
        cite: trace.cite('solana', 'receipts'),
      }),
    balance: () =>
      Promise.resolve({
        data: world.balance ?? 2_000_000_000n,
        cite: trace.cite('solana', 'balance'),
      }),
    join: (at) => {
      sent.push(`join ${at}`);
      return Promise.resolve('sig-join');
    },
    call: (mint, exits) => {
      sent.push(`call ${mint}`);
      calls.push(exits);
      return world.callError !== undefined && calls.length === 1
        ? Promise.reject(world.callError)
        : Promise.resolve(`sig-${mint.slice(0, 4)}`);
    },
  };
  const play = (isDryRun = false, strategy: Strategy = 'momentum') =>
    tick({ api, chain, trace, strategy, minimum: 'BBB', calls: 3, isDryRun, now: () => NOW });
  return { play, sent, calls };
}

describe('tick', () => {
  it('joins, then calls the strongest movers that pass the check, citing every figure', async () => {
    const { play, sent, calls } = setup();

    const record = await play();

    expect(
      record.decisions.map(({ action, mint = '' }) => `${action} ${mint}`.trim()),
    ).toStrictEqual(['join', `call ${UP}`, `skip ${FAILS}`, `call ${STEADY}`, `call ${LATE}`]);
    expect(sent).toStrictEqual([`join ${SEASON}`, `call ${UP}`, `call ${STEADY}`, `call ${LATE}`]);
    // Momentum on 10% daily volatility: +30% and -15%, fixed in every receipt.
    expect(calls).toStrictEqual(
      Array.from({ length: 3 }, () => ({ takeProfitBps: 3000, stopLossBps: 1500 })),
    );
    expect(record.decisions[1]).toMatchObject({
      reason: expect.stringContaining('Takes profit at +30% and stops at -15%.') as unknown,
      figures: { takeProfitPercent: 30, stopLossPercent: 15, dailyVolatility: 0.1 },
    });
    expect(record).toMatchObject({
      mode: 'live',
      player: PLAYER,
      strategy: 'momentum',
      season: { id: 3 },
    });
    const known = new Set(record.sources.map(({ id }) => id));
    for (const decision of record.decisions) {
      expect(decision.cites.length).toBeGreaterThan(0);
      expect(decision.cites.every((cite) => known.has(cite))).toBe(true);
    }
  });

  it('orders its calls by the strategy it runs, and says so', async () => {
    const { play, sent } = setup();

    const record = await play(false, 'steady');

    expect(sent).toStrictEqual([`join ${SEASON}`, `call ${LATE}`, `call ${STEADY}`, `call ${UP}`]);
    expect(record.decisions.find(({ action }) => action === 'call')?.reason).toBe(
      'Passes the BBB check, with the calmest 24 hours among the rest. Takes profit at +20% and stops at -10%.',
    );
  });

  it('skips a token the program refuses and calls the next', async () => {
    const { play, sent } = setup({ callError: new Error('custom program error: 0x1770') });

    const record = await play();

    expect(record.decisions[1]).toMatchObject({
      action: 'skip',
      mint: UP,
      reason: expect.stringContaining('no current grade') as unknown,
    });
    expect(sent).toStrictEqual([`join ${SEASON}`, `call ${UP}`, `call ${STEADY}`, `call ${LATE}`]);
  });

  it('stops after a call that may have landed, so it never spends a second one', async () => {
    const { play, sent } = setup({ callError: new Error('Too Many Requests') });

    const record = await play();

    expect(record.decisions.at(-1)).toMatchObject({
      action: 'stop',
      reason: 'Stopped: Too Many Requests',
    });
    expect(sent).toStrictEqual([`join ${SEASON}`, `call ${UP}`]);
  });

  it('decides the same in a dry run but sends nothing', async () => {
    const { play, sent } = setup();

    const record = await play(true);

    expect(record.mode).toBe('dry-run');
    expect(record.decisions.filter(({ action }) => action === 'call')).toHaveLength(3);
    expect(record.decisions.some((decision) => 'signature' in decision)).toBe(false);
    expect(sent).toStrictEqual([]);
  });

  it('spreads its calls until bets close: one is due early in the window', async () => {
    const { play, sent } = setup({
      season: season({ startsAt: NOW_SECONDS - 3600, endsAt: NOW_SECONDS + 23 * 3600 }),
    });

    await play();

    expect(sent.filter((line) => line.startsWith('call'))).toStrictEqual([`call ${UP}`]);
  });

  it('holds once bets close, when a call would not count', async () => {
    const { play, sent } = setup({
      joinedAt: NOW_SECONDS - 13 * 3600,
      season: season({ startsAt: NOW_SECONDS - 14 * 3600, endsAt: NOW_SECONDS + 10 * 3600 }),
    });

    const record = await play();

    expect(sent).toStrictEqual([]);
    expect(record.decisions.at(-1)?.reason).toMatch(/Bets are closed/);
  });

  it('only fills the slots left this season and skips tokens it called this season or today', async () => {
    const joinedAt = NOW_SECONDS - 1800;
    const { play, sent } = setup({
      joinedAt,
      receipts: [
        { mint: UP as Address, postedAt: joinedAt + 60 },
        // Last season, but earlier today (UTC): the program takes one receipt a token a day.
        { mint: STEADY as Address, postedAt: NOW_SECONDS - 9 * 3600 },
      ],
    });

    await play();

    expect(sent).toStrictEqual([`call ${LATE}`]);
  });

  it('calls a token again in a later season, on another day', async () => {
    const joinedAt = NOW_SECONDS - 1800;
    const { play, sent } = setup({
      joinedAt,
      receipts: [
        { mint: UP as Address, postedAt: joinedAt + 60 },
        { mint: STEADY as Address, postedAt: joinedAt - 86_400 },
      ],
    });

    await play();

    expect(sent).toStrictEqual([`call ${STEADY}`, `call ${LATE}`]);
  });

  it.each([
    ['stale ratings', { asOf: '2026-12-14T09:00:00Z' }, /stale data/],
    ['a season about to end', { season: season({ endsAt: NOW_SECONDS + 3600 }) }, /two hours/],
    ['a settled season', { season: season({ status: 'settled' }) }, /not open/],
    [
      'entries closed at halftime',
      { season: season({ startsAt: NOW_SECONDS - 20 * 3600 }) },
      /halfway point/,
    ],
    ['an empty wallet', { balance: 10_000n }, /faucet/],
    ['an API outage', { failApi: true }, /answered 503/],
  ])('stops without sending anything on %s', async (_label, world: World, reason) => {
    const { play, sent } = setup(world);

    const record = await play();

    expect(record.decisions.at(-1)).toMatchObject({
      action: 'stop',
      reason: expect.stringMatching(reason) as unknown,
    });
    expect(sent).toStrictEqual([]);
  });
});

describe('callsDue', () => {
  const since = 0;
  const lock = 12 * 3600;

  it('spreads the calls evenly until bets close', () => {
    expect(callsDue(4, since, lock, 0)).toBe(1);
    expect(callsDue(4, since, lock, 4 * 3600)).toBe(2);
    expect(callsDue(4, since, lock, 7 * 3600)).toBe(3);
  });

  it('makes every call due in the last two hours, and none after bets close', () => {
    expect(callsDue(4, since, lock, 10 * 3600)).toBe(4);
    expect(callsDue(4, since, lock, lock)).toBe(0);
  });
});
