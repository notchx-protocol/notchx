import { describe, expect, it } from 'vitest';

import { gradeMixBars } from './grade-mix.ts';

describe('gradeMixBars', () => {
  it('stacks each run by grade share, best grades on top', () => {
    const bars = gradeMixBars([
      { runId: 7, asOf: '2026-12-13T00:00:00Z', counts: { CC: 1, A: 3 } },
      { runId: 8, asOf: '2026-12-13T01:00:00Z', counts: { B: 2 } },
    ]);

    expect(bars).toStrictEqual([
      { runId: 7, x: 0, grade: 'A', y: 0, height: 75 },
      { runId: 7, x: 0, grade: 'CC', y: 75, height: 25 },
      { runId: 8, x: 1, grade: 'B', y: 0, height: 100 },
    ]);
  });
});
