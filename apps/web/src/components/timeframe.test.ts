import { describe, expect, it } from 'vitest';

import { inTimeframe } from './timeframe.tsx';

const HOUR = 3_600_000;

describe('inTimeframe', () => {
  it('keeps the points within the range back from the latest one', () => {
    const series = [0, 10, 20, 30, 40].map((hours) => ({ t: hours * 24 * HOUR }));

    expect(inTimeframe(series, 'all')).toHaveLength(5);
    expect(inTimeframe(series, '7d')).toStrictEqual([{ t: 40 * 24 * HOUR }]);
    expect(inTimeframe([...series, { t: 41 * 24 * HOUR }], '7d')).toHaveLength(2);
    expect(
      inTimeframe(
        series.map(({ t }) => ({ t: t / 24 })),
        '24h',
      ),
    ).toHaveLength(3);
    expect(inTimeframe([], '24h')).toStrictEqual([]);
    const hours = [0, 1, 2, 3, 4, 5, 6, 7].map((hour) => ({ t: hour * HOUR }));
    expect(inTimeframe(hours, '6h').map(({ t }) => t / HOUR)).toStrictEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});
