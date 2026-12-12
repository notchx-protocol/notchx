import { describe, expect, it } from 'vitest';

import { formatMetric, metricLabel } from './metrics.ts';

describe('formatMetric', () => {
  it.each([
    ['reserveUsd', 2_500_000, '$2.5M'],
    ['dailyVolatility', 0.0812, '8.1%'],
    ['top10HolderPercent', 34.56, '34.6%'],
    ['turnover', 3.456, '3.46×'],
    ['ageDays', 310.4, '310 days'],
    ['holderCount', 12_345, '12,345'],
    ['mintAuthority', 'revoked', 'revoked'],
    ['holderCount', null, 'unknown'],
  ] as const)('%s %j → %s', (key, value, expected) => {
    expect(formatMetric(key, value)).toBe(expected);
  });

  it('falls back to the key for unknown metrics', () => {
    expect(metricLabel('somethingNew')).toBe('somethingNew');
  });
});
