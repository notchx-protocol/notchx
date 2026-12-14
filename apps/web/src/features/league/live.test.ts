import { describe, expect, it } from 'vitest';

import { seasonPhase, timeLeft } from './live.ts';

const START = 1_800_000_000;
const END = 1_800_086_400;
const LOCK = START + 43_200;
const TIMES = { startsAt: START, endsAt: END };
const WINDOW = 3 * 24 * 3600;

describe('seasonPhase', () => {
  it('follows an open season from entries to the lock, scoring and refunds', () => {
    expect(seasonPhase('open', TIMES, null)).toBe('open');
    expect(seasonPhase('open', TIMES, LOCK - 1)).toBe('open');
    expect(seasonPhase('open', TIMES, LOCK)).toBe('locked');
    expect(seasonPhase('open', TIMES, END - 1)).toBe('locked');
    expect(seasonPhase('open', TIMES, END)).toBe('scoring');
    expect(seasonPhase('open', TIMES, END + WINDOW - 1)).toBe('scoring');
    expect(seasonPhase('open', TIMES, END + WINDOW)).toBe('refunding');
  });

  it('keeps what Solana says once a season is closed', () => {
    expect(seasonPhase('settled', TIMES, END + WINDOW)).toBe('settled');
    expect(seasonPhase('refunding', TIMES, END - 1)).toBe('refunding');
  });
});

describe('timeLeft', () => {
  it('shows hours and minutes, then minutes', () => {
    expect([timeLeft(3 * 3600 + 25 * 60), timeLeft(59 * 60), timeLeft(0)]).toStrictEqual([
      '3 h 25 min',
      '59 min',
      '0 min',
    ]);
  });
});
