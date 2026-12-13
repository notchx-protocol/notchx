import { describe, expect, it } from 'vitest';

import { sameTicker } from './same-ticker.ts';

const tokens = [
  { address: 'a', symbol: 'NBR' },
  { address: 'b', symbol: 'nbr' },
  { address: 'c', symbol: 'GIGA' },
];

describe('sameTicker', () => {
  it('finds other mints with the ticker, ignoring case', () => {
    expect(sameTicker(tokens, { address: 'a', symbol: 'NBR' })).toStrictEqual([tokens[1]]);
  });

  it('finds none for a unique ticker', () => {
    expect(sameTicker(tokens, { address: 'c', symbol: 'GIGA' })).toStrictEqual([]);
  });
});
