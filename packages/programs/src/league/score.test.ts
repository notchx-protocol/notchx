import { describe, expect, it } from 'vitest';

import { scoreSeason } from './score.ts';

import type { LeaguePrice, ScoreInput } from './score.ts';

const START = 1_800_000_000;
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
