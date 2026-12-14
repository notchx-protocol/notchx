import { describe, expect, it } from 'vitest';

import { seasonPhase, timeLeft } from './live.ts';

const END = 1_800_086_400;
const WINDOW = 3 * 24 * 3600;

describe('seasonPhase', () => {
  it('follows an open season from entries to scoring to refunds', () => {
    expect(seasonPhase('open', END, null)).toBe('open');
    expect(seasonPhase('open', END, END - 1)).toBe('open');
    expect(seasonPhase('open', END, END)).toBe('scoring');
    expect(seasonPhase('open', END, END + WINDOW - 1)).toBe('scoring');
    expect(seasonPhase('open', END, END + WINDOW)).toBe('refunding');
  });

  it('keeps what Solana says once a season is closed', () => {
    expect(seasonPhase('settled', END, END + WINDOW)).toBe('settled');
    expect(seasonPhase('refunding', END, END - 1)).toBe('refunding');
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
