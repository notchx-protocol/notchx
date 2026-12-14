import { describe, expect, it } from 'vitest';

import { sameTicker } from './same-ticker.ts';

const tokens = [
  { address: 'a', symbol: 'NBR' },
  { address: 'b', symbol: 'nbr' },
  { address: 'c', symbol: 'GIGA' },
  // Renders as NBR.
  { address: 'd', symbol: `NBR${String.fromCodePoint(0x20_0b)}` },
];

describe('sameTicker', () => {
  it('finds other mints with a ticker that looks the same', () => {
    expect(sameTicker(tokens, { address: 'a', symbol: 'NBR' })).toStrictEqual([
      tokens[1],
      tokens[3],
    ]);
  });

  it('finds none for a unique ticker', () => {
    expect(sameTicker(tokens, { address: 'c', symbol: 'GIGA' })).toStrictEqual([]);
  });
});
