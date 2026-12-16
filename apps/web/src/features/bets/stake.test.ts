import { describe, expect, it } from 'vitest';

import { MIN_STAKE } from '@notchx/programs';

import { maxStake, parseSol, quoteStake, stakeProblem } from './stake.tsx';

const SOL = 1_000_000_000n;

describe('parseSol', () => {
  it('reads plain decimals as lamports', () => {
    expect(parseSol('0.25')).toBe(SOL / 4n);
    expect(parseSol('1')).toBe(SOL);
    expect(parseSol('.5')).toBe(SOL / 2n);
    expect(parseSol('0.0001')).toBe(100_000n);
  });

  it('refuses anything else', () => {
    for (const text of ['', '.', 'abc', '1e3', '-1', '0.00001', '1,5']) {
      expect(parseSol(text)).toBeUndefined();
    }
  });
});

describe('stakeProblem', () => {
  it('names what is wrong with a stake', () => {
    expect(stakeProblem(undefined, undefined)).toBe('Enter an amount');
    expect(stakeProblem(SOL / 1000n, undefined)).toBe('At least 0.01 SOL');
    expect(stakeProblem(1000n * SOL, undefined)).toBeUndefined();
    expect(stakeProblem(SOL / 2n, SOL / 2n)).toBe('Not enough SOL');
    expect(stakeProblem(SOL / 2n, SOL)).toBeUndefined();
  });

  it('keeps rent and fees out of the most a wallet can stake', () => {
    expect(maxStake(SOL / 2n)).toBe(SOL / 2n - SOL / 100n);
    expect(maxStake(50n * SOL)).toBe(50n * SOL - SOL / 100n);
    expect(maxStake(undefined)).toBeUndefined();
    // A balance with dust rounds down to a stake parseSol reads back.
    expect(maxStake(123_456_789n)).toBe(113_400_000n);
    expect(parseSol('0.1134')).toBe(113_400_000n);
  });
});

describe('quoteStake', () => {
  it('quotes the typed stake, held to the limits', () => {
    expect(quoteStake('0.5')).toBe(SOL / 2n);
    expect(quoteStake('90')).toBe(90n * SOL);
    expect(quoteStake('0.001')).toBe(MIN_STAKE);
    expect(quoteStake('')).toBe(SOL / 10n);
    expect(quoteStake('abc')).toBe(SOL / 10n);
  });
});
