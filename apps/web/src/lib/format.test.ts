import { describe, expect, it } from 'vitest';

import {
  formatDateTime,
  formatHours,
  formatPercent,
  formatPrice,
  formatShare,
  formatSol,
  formatUsd,
  humanize,
  shortAddress,
} from './format.ts';

describe('format', () => {
  it('formats money compactly and marks missing values', () => {
    expect([formatUsd(1_250_000), formatUsd(null)]).toStrictEqual(['$1.3M', '—']);
  });

  it('keeps four significant digits for tiny prices', () => {
    expect(formatPrice(0.0000123456)).toBe('$0.00001235');
  });

  it('signs percent changes', () => {
    expect([formatPercent(12.34), formatPercent(-3), formatPercent(0)]).toStrictEqual([
      '+12.3%',
      '-3%',
      '0%',
    ]);
  });

  it('formats shares and tracked durations', () => {
    expect([formatShare(1 / 3), formatShare(0), formatShare(null)]).toStrictEqual([
      '33%',
      '0%',
      '—',
    ]);
    expect([formatHours(8.6), formatHours(47.4), formatHours(60)]).toStrictEqual([
      '9 h',
      '47 h',
      '2.5 d',
    ]);
  });

  it('formats lamports as SOL', () => {
    expect([formatSol('50000000'), formatSol(1_234_567_890n), formatSol('0')]).toStrictEqual([
      '0.05 SOL',
      '1.2346 SOL',
      '0 SOL',
    ]);
  });

  it('shows times in UTC', () => {
    expect(formatDateTime('2026-12-12T17:45:00.000Z')).toBe('12 Dec 2026, 17:45 UTC');
  });

  it('shortens addresses and humanizes ids', () => {
    expect(shortAddress('So11111111111111111111111111111111111111112')).toBe('So11…1112');
    expect(humanize('freeze_authority_active')).toBe('Freeze authority active');
  });
});
