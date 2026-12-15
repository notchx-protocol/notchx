import { describe, expect, it } from 'vitest';

import { seasonCalls } from './season-view.ts';

const at = (iso: string) => ({ observedAt: iso });
const calls = [
  { address: 'a', change: 9, prices: [at('2026-12-15T10:00:00Z'), at('2026-12-15T12:00:00Z')] },
  { address: 'b', change: 4, prices: [at('2026-12-15T10:00:00Z')] },
  { address: 'c', change: 1, prices: [] },
];

describe('seasonCalls', () => {
  it('keeps the scored calls at their season change, priced to their season exit', () => {
    const scored = [
      { receipt: 'a', change: -1.5, exit: { at: Date.parse('2026-12-15T11:00:00Z') / 1000 } },
      { receipt: 'b', change: null, exit: null },
    ];
    expect(seasonCalls(calls, scored)).toStrictEqual([
      { address: 'a', change: -1.5, prices: [at('2026-12-15T10:00:00Z')] },
      { address: 'b', change: undefined, prices: [] },
    ]);
  });

  it('keeps nothing for a season that scored none of them', () => {
    expect(seasonCalls(calls, [])).toStrictEqual([]);
  });
});
