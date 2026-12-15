import { describe, expect, it } from 'vitest';

import { LEAGUE_ADMIN } from '@notchx/programs';

import { changeSince, leaderboard } from './track-record.ts';

const PRICES = [
  { observedAt: '2026-12-13T10:00:00Z', priceUsd: 1 },
  { observedAt: '2026-12-13T11:00:00Z', priceUsd: 2 },
  { observedAt: '2026-12-13T12:00:00Z', priceUsd: 3 },
];
const at = (iso: string) => Date.parse(iso) / 1000;

describe('receipt track record', () => {
  it('counts from a price at least five minutes after the receipt, never one before it', () => {
    // Posted at 10:30, after the 10:00 price: the entry is 11:00's $2.
    expect(changeSince(at('2026-12-13T10:30:00Z'), PRICES)).toBe(50);
    // Posted at 10:57, too close to 11:00 to trust its price: the entry is 12:00's $3, the latest,
    // so nothing has moved yet.
    expect(changeSince(at('2026-12-13T10:57:00Z'), PRICES)).toBeUndefined();
    expect(changeSince(at('2026-12-13T11:00:00Z'), PRICES)).toBeUndefined();
    expect(
      changeSince(at('2026-12-13T10:57:00Z'), [
        ...PRICES,
        { observedAt: '2026-12-13T13:00:00Z', priceUsd: 3 },
      ]),
    ).toBe(0);
    expect(changeSince(at('2026-12-13T12:30:00Z'), PRICES)).toBeUndefined();
    expect(changeSince(0, [])).toBeUndefined();
  });

  it('gives no change when the prices start after the receipt', () => {
    // A cut-short window: its first price is no evidence of the price at entry.
    expect(changeSince(at('2026-12-13T09:00:00Z'), PRICES)).toBeUndefined();
  });

  it('scores a token that went to zero as a total loss', () => {
    const dead = [...PRICES, { observedAt: '2026-12-13T13:00:00Z', priceUsd: 0 }];

    expect(changeSince(at('2026-12-13T10:30:00Z'), dead)).toBe(-100);
    expect(changeSince(at('2026-12-13T12:30:00Z'), dead)).toBe(-100);
  });

  it('ranks callers by their average change, with their typical grade at call', () => {
    const board = leaderboard([
      { caller: 'alice', grade: 'CC', postedAt: 1, change: -50 },
      { caller: 'bob', grade: 'A', postedAt: 2, change: 20 },
      { caller: 'bob', grade: 'AA', postedAt: 3, change: undefined },
      { caller: 'alice', grade: 'CCC', postedAt: 4, change: 10 },
      { caller: 'alice', grade: 'B', postedAt: 5, change: 30 },
      { caller: 'carol', grade: 'D', postedAt: 6, change: undefined },
      { caller: LEAGUE_ADMIN, grade: 'BBB', postedAt: 7, change: -12 },
    ]);
    expect(board).toStrictEqual([
      { caller: 'bob', calls: 2, average: 20, hitRate: 1, typicalGrade: 'A', latestAt: 3 },
      {
        caller: 'alice',
        calls: 3,
        average: -10 / 3,
        hitRate: 2 / 3,
        typicalGrade: 'CCC',
        latestAt: 5,
      },
      {
        caller: 'carol',
        calls: 1,
        average: undefined,
        hitRate: undefined,
        typicalGrade: 'D',
        latestAt: 6,
      },
    ]);
  });
});
