import { describe, expect, it } from 'vitest';

import { tickerKey } from './ticker.ts';

/** Builds a symbol from code points, so the test source holds no invisible characters. */
const chars = (...points: number[]) => String.fromCodePoint(...points);
const B = 0x42;
const O = 0x4f;
const N = 0x4e;
const K = 0x4b;

describe('tickerKey', () => {
  it.each([
    ['upper case', 'bonk'],
    ['a Cyrillic O', chars(B, 0x4_1e, N, K)],
    ['a lower-case Cyrillic o', chars(0x62, 0x4_3e, 0x6e, 0x6b)],
    ['a zero-width space', chars(B, O, N, K, 0x20_0b)],
    ['bidi isolates', chars(0x20_66, B, O, N, K, 0x20_69)],
    ['surrounding spaces', ' BONK '],
    ['fullwidth letters', chars(0xff_22, 0xff_2f, 0xff_2e, 0xff_2b)],
    ['a Greek B', chars(0x3_92, O, N, K)],
  ])('reads a symbol with %s as BONK', (_label, symbol) => {
    expect(tickerKey(symbol)).toBe('BONK');
  });

  it('keeps tickers that look different apart', () => {
    expect(tickerKey('B0NK')).not.toBe(tickerKey('BONK'));
    expect(tickerKey('WIF')).not.toBe(tickerKey('WIFI'));
  });
});
