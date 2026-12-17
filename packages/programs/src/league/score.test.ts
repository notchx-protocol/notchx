import { describe, expect, it } from 'vitest';

import { LEAGUE_RULES, scoreSeason } from './score.ts';

import type { LeaguePrice, ScoreInput } from './score.ts';

// Before LEAGUE_RULES.from: scored by HOURLY_RULES.
const START = 1_797_000_000;
const END = START + 24 * 3600;
const HOUR = 3600;

const iso = (unix: number) => new Date(unix * 1000).toISOString();

/** Hourly prices from the season start: one per value. */
function hourly(...values: number[]): LeaguePrice[] {
  return values.map((priceUsd, index) => ({ observedAt: iso(START + index * HOUR), priceUsd }));
}

function input(overrides: Partial<ScoreInput> = {}): ScoreInput {
  return {
    season: { id: 1, address: 'season', startsAt: START, endsAt: END },
    entries: [],
    receipts: [],
    prices: new Map(),
    ...overrides,
  };
}

/** Three calls by `player`, one per mint, ten minutes after `from`. */
function threeCalls(player: string, from = START) {
  return ['up', 'flat', 'down'].map((mint) => ({
    address: `${player}-${mint}`,
    mint,
    caller: player,
    postedAt: from + 600,
  }));
}

const PRICES = new Map([
  ['up', hourly(1, 1, 2)],
  ['flat', hourly(1, 1, 1)],
  ['down', hourly(1, 1, 0.5)],
]);
/** As `PRICES`, but the up token goes fiftyfold. */
const LUCKY = new Map([...PRICES, ['up', hourly(1, 1, 50)]]);

describe('scoreSeason', () => {
  it('prices each call from the first hourly price after a five-minute delay to the end', () => {
    const result = scoreSeason(
      input({
        entries: [{ player: 'alice', joinedAt: START }],
        receipts: threeCalls('alice'),
        prices: PRICES,
      }),
    );
    const [alice] = result.standings;
    // Posted at START + 600, so the entry is the price at START + 1h, not the one at START.
    expect(alice?.calls.map((call) => call.entry?.at)).toStrictEqual([
      START + HOUR,
      START + HOUR,
      START + HOUR,
    ]);
    // Calls posted at the same time are listed by mint.
    expect(alice?.calls.map((call) => [call.mint, call.change])).toStrictEqual([
      ['down', -50],
      ['flat', 0],
      ['up', 100],
    ]);
    expect(alice?.average).toBeCloseTo(50 / 3);
    expect(result.winner).toBe('alice');
  });

  it('counts only calls posted after joining and before bets close', () => {
    const result = scoreSeason(
      input({
        entries: [{ player: 'bob', joinedAt: START + HOUR }],
        receipts: [
          ...threeCalls('bob'),
          { address: 'late', mint: 'up', caller: 'bob', postedAt: END },
          // Bets closed at the halfway point: a call after it cannot steer the locked pool.
          { address: 'locked', mint: 'flat', caller: 'bob', postedAt: START + 13 * HOUR },
          { address: 'other', mint: 'up', caller: 'carol', postedAt: START + 2 * HOUR },
        ],
        prices: PRICES,
      }),
    );
    expect(result.standings[0]?.calls).toHaveLength(0);
    expect(result.winner).toBeNull();
  });

  it('needs three priced calls to win and ranks ties by the earlier entry', () => {
    const result = scoreSeason(
      input({
        entries: [
          { player: 'late', joinedAt: START + 60 },
          { player: 'early', joinedAt: START },
          { player: 'few', joinedAt: START },
        ],
        receipts: [
          ...threeCalls('late'),
          ...threeCalls('early'),
          { address: 'few-up', mint: 'up', caller: 'few', postedAt: START + 600 },
        ],
        prices: PRICES,
      }),
    );
    expect(result.standings.map((standing) => [standing.rank, standing.player])).toStrictEqual([
      [1, 'early'],
      [2, 'late'],
      [3, 'few'],
    ]);
    expect(result.standings[2]).toMatchObject({ eligible: false, average: 100 });
    expect(result.winner).toBe('early');
  });

  it('leaves calls unpriced without a usable price, and ignores prices after the end', () => {
    const afterEnd = { observedAt: iso(END + HOUR), priceUsd: 9 };
    const nearEnd = (priceUsd: number) => [{ observedAt: iso(END - 300), priceUsd }];
    const prices = new Map([
      ['up', [...hourly(1), afterEnd]],
      ['flat', nearEnd(NaN)],
      ['down', nearEnd(2)],
    ]);
    // Called just before bets close, so they count; their prices come late or not at all.
    const receipts = threeCalls('alice', START + 12 * HOUR - 1200);
    const result = scoreSeason(
      input({ entries: [{ player: 'alice', joinedAt: START }], receipts, prices }),
    );
    expect(result.standings[0]?.calls.map((call) => [call.mint, call.change])).toStrictEqual([
      ['down', 0],
      ['flat', null],
      ['up', null],
    ]);
    expect(result.standings[0]?.pricedCalls).toBe(1);
    expect(result.winner).toBeNull();
  });

  it('scores a token that went to zero as a total loss', () => {
    const prices = new Map([
      ['up', hourly(1, 1, 0)],
      ['flat', hourly(1, 0, 0)],
      ['down', hourly(1, 1, 0.5)],
    ]);
    const result = scoreSeason(
      input({
        entries: [{ player: 'alice', joinedAt: START }],
        receipts: threeCalls('alice'),
        prices,
      }),
    );

    expect(result.standings[0]?.calls.map((call) => [call.mint, call.change])).toStrictEqual([
      ['down', -50],
      ['flat', -100],
      ['up', -100],
    ]);
  });

  it('counts each token once, from its first call', () => {
    const result = scoreSeason(
      input({
        entries: [{ player: 'alice', joinedAt: START }],
        receipts: [
          ...threeCalls('alice'),
          { address: 'again', mint: 'up', caller: 'alice', postedAt: START + 2 * HOUR },
        ],
        prices: PRICES,
      }),
    );
    // Calls posted together are listed by mint: down, flat, up.
    expect(result.standings[0]?.calls.map((call) => call.receipt)).toStrictEqual([
      'alice-down',
      'alice-flat',
      'alice-up',
    ]);
    expect(result.standings[0]?.pricedCalls).toBe(3);
  });

  it('caps a call at +500% so one lucky token cannot carry a season', () => {
    const result = scoreSeason(
      input({
        entries: [{ player: 'alice', joinedAt: START }],
        receipts: threeCalls('alice'),
        prices: LUCKY,
      }),
    );
    const up = result.standings[0]?.calls.find((call) => call.mint === 'up');
    expect(up?.change).toBe(500);
  });

  it('exits at the mean of the last six hours, so a final pump moves it little', () => {
    // Flat at 1 until the last hour, when the price jumps to 7.
    const pumped = Array.from({ length: 25 }, (_, hour) => ({
      observedAt: iso(START + hour * HOUR),
      priceUsd: hour === 24 ? 7 : 1,
    }));
    const result = scoreSeason(
      input({
        entries: [{ player: 'alice', joinedAt: START }],
        receipts: threeCalls('alice'),
        prices: new Map([...PRICES, ['up', pumped]]),
      }),
    );
    const up = result.standings[0]?.calls.find((call) => call.mint === 'up');
    // Seven prices from END - 6h to END: six at 1 and one at 7.
    expect(up?.exit).toStrictEqual({ at: END, priceUsd: 13 / 7 });
    expect(up?.change).toBeCloseTo((13 / 7 - 1) * 100);
  });
});

describe('scoreSeason from LEAGUE_RULES.from', () => {
  const FIVE = LEAGUE_RULES.candleSeconds;
  const S = LEAGUE_RULES.from + 7 * HOUR;
  const E = S + 24 * HOUR;
  /** The open time of the nth candle from the first a call at S + 60 enters at. */
  const at = (index: number) => S + 600 + index * FIVE;
  const candle = (index: number, open: number, high: number, low: number, close: number) => ({
    startAt: at(index),
    open,
    high,
    low,
    close,
  });

  /** Flat 5-minute candles at `price` from `from` until `until`. */
  function flat(price: number, from: number, until: number) {
    return Array.from({ length: (until - from) / FIVE }, (_, index) => ({
      startAt: from + index * FIVE,
      open: price,
      high: price,
      low: price,
      close: price,
    }));
  }

  /** At 1 until the last six hours, then at `last`. */
  const endingAt = (last: number) => [...flat(1, S, E - 6 * HOUR), ...flat(last, E - 6 * HOUR, E)];

  function candleInput(overrides: Partial<ScoreInput>): ScoreInput {
    return input({ season: { id: 2, address: 'season', startsAt: S, endsAt: E }, ...overrides });
  }

  const call = (caller: string, mint: string, exits = {}) => ({
    address: `${caller}-${mint}`,
    mint,
    caller,
    postedAt: S + 60,
    ...exits,
  });

  it('enters at the first candle after the delay and holds a call without exits to the end', () => {
    // 2 for the first three of the last six hours and 4 for the rest: a mean close of 3.
    const candles = [
      ...flat(1, S, E - 6 * HOUR),
      ...flat(2, E - 6 * HOUR, E - 3 * HOUR),
      ...flat(4, E - 3 * HOUR, E),
    ];
    const result = scoreSeason(
      candleInput({
        entries: [{ player: 'alice', joinedAt: S }],
        receipts: [call('alice', 'm')],
        candles: new Map([['m', candles]]),
      }),
    );

    expect(result.rules).toBe(LEAGUE_RULES);
    // Posted at S + 60: the candle at S + 300 opens too soon, the one at S + 600 is the entry.
    expect(result.standings[0]?.calls).toStrictEqual([
      {
        receipt: 'alice-m',
        mint: 'm',
        postedAt: S + 60,
        entry: { at: S + 600, priceUsd: 1 },
        exit: { at: E - FIVE, priceUsd: 3 },
        change: 200,
        takeProfitBps: null,
        stopLossBps: null,
        exitBy: 'end',
      },
    ]);
  });

  it('leaves at the first exit a candle reaches, the stop first when one candle reaches both', () => {
    const exits = { takeProfitBps: 10_000, stopLossBps: 5000 };
    const candles = new Map([
      // Through 2 in the third candle: out at 2, whatever comes after.
      [
        'tp',
        [
          candle(0, 1, 1.1, 0.9, 1),
          candle(1, 1, 1.5, 1, 1.5),
          candle(2, 1.5, 2.5, 1.5, 2.2),
          candle(3, 0.1, 0.1, 0.1, 0.1),
        ],
      ],
      // Down through 0.5 in the second: out at 0.5.
      ['sl', [candle(0, 1, 1.1, 0.9, 1), candle(1, 1, 1, 0.4, 0.6)]],
      // Opens at 0.25, under the stop: out at the open.
      ['gap', [candle(0, 1, 1, 1, 1), candle(1, 0.25, 0.25, 0.01, 0.02)]],
      // Through both in one candle: the stop counts.
      ['both', [candle(0, 1, 2.5, 0.4, 1)]],
    ]);
    const [alice] = scoreSeason(
      candleInput({
        entries: [{ player: 'alice', joinedAt: S }],
        receipts: ['tp', 'sl', 'gap', 'both'].map((mint) => call('alice', mint, exits)),
        candles,
      }),
    ).standings;

    expect(
      alice?.calls.map(({ mint, exit, change, exitBy }) => [mint, exit?.at, change, exitBy]),
    ).toStrictEqual([
      ['both', at(0), -50, 'stop_loss'],
      ['gap', at(1), -75, 'stop_loss'],
      ['sl', at(1), -50, 'stop_loss'],
      ['tp', at(2), 100, 'take_profit'],
    ]);
  });

  it('scores the first ten calls as ten equal stakes, an unused one in cash', () => {
    const mints = Array.from({ length: 12 }, (_, index) => `m${String(index)}`);
    const candles = new Map([
      ...mints.map((mint) => [mint, endingAt(2)] as const),
      ['up', endingAt(2)],
      ['flat', endingAt(1)],
      ['down', endingAt(0.5)],
    ]);
    const result = scoreSeason(
      candleInput({
        entries: ['alice', 'bob', 'carol'].map((player) => ({ player, joinedAt: S })),
        receipts: [
          ...threeCalls('alice', S).map((receipt) => ({ ...receipt, postedAt: S + 60 })),
          // Twelve calls that each double: only the first ten take a stake.
          ...mints.map((mint) => call('bob', mint)),
          // Two calls that double: a fine return, but too few calls to win.
          call('carol', 'm0'),
          call('carol', 'm1'),
        ],
        candles,
      }),
    );

    expect(
      result.standings.map(({ player, pricedCalls, average, eligible }) => [
        player,
        pricedCalls,
        average,
        eligible,
      ]),
    ).toStrictEqual([
      ['bob', 10, 100, true],
      // +100, 0 and -50 over ten stakes.
      ['alice', 3, 5, true],
      ['carol', 2, 20, false],
    ]);
    expect(result.winner).toBe('bob');
  });

  it('leaves a call unpriced without a candle that closed after the delay and by the end', () => {
    // Too early, still open at the end, and after the end.
    const late = { startAt: E - 60, open: 1, high: 1, low: 1, close: 1 };
    const candles = [...flat(1, S, S + 600), late, ...flat(1, E, E + HOUR)];
    const [alice] = scoreSeason(
      candleInput({
        entries: [{ player: 'alice', joinedAt: S }],
        receipts: [call('alice', 'm')],
        candles: new Map([['m', candles]]),
      }),
    ).standings;

    expect(alice).toMatchObject({ pricedCalls: 0, average: null, eligible: false });
    expect(alice?.calls[0]).toMatchObject({ entry: null, change: null, exitBy: null });
  });
});
