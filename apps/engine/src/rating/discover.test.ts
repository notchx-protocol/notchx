import { describe, expect, it, vi } from 'vitest';

import type { CoingeckoClient } from '@notchx/coingecko';

import { fakeClient, poolsFor } from '../../test/fakes.ts';

import { discoverTokens, EXCLUDED_CATEGORIES, SEGMENTS } from './discover.ts';

function fullPage(prefix: string) {
  return poolsFor(Array.from({ length: 20 }, (_, index) => `${prefix}${index}`));
}

describe('discoverTokens', () => {
  it('drops excluded categories and duplicates, keeping volume order', async () => {
    const screenPools = vi.fn<CoingeckoClient['screenPools']>((query) =>
      Promise.resolve(
        query.page === 1
          ? poolsFor(['AAA', 'USDC', 'BBB', 'AAA'], { coinIds: { USDC: 'usd-coin' } })
          : [],
      ),
    );
    const getCategoryCoinIds = vi.fn<CoingeckoClient['getCategoryCoinIds']>((category) =>
      Promise.resolve(category === 'stablecoins' ? ['usd-coin'] : []),
    );

    await expect(
      discoverTokens(fakeClient({ screenPools, getCategoryCoinIds }), 10),
    ).resolves.toStrictEqual(['AAA', 'BBB']);
    expect(getCategoryCoinIds).toHaveBeenCalledTimes(EXCLUDED_CATEGORIES.length);
    for (const segment of SEGMENTS) {
      expect(screenPools).toHaveBeenCalledWith({ ...segment.filters, page: 10 });
    }
  });

  it('fills the limit when every token has several pools', async () => {
    // Ten pages of 20 pools, four pools a token: 50 tokens a segment.
    const screenPools = vi.fn<CoingeckoClient['screenPools']>((query) => {
      const segment = query.poolAgeHoursMin === undefined ? 'new' : 'old';
      return Promise.resolve(
        poolsFor(Array.from({ length: 20 }, (_, index) => `${segment}-${query.page}-${index % 5}`)),
      );
    });

    const found = await discoverTokens(fakeClient({ screenPools }), 100);

    expect(found).toHaveLength(100);
  });

  it('drops large caps, wrapped and tokenized assets, listed or not', async () => {
    const screenPools = vi.fn<CoingeckoClient['screenPools']>((query) =>
      Promise.resolve(
        query.page === 1 && query.poolAgeHoursMin === undefined
          ? poolsFor(['BRIDGED', 'SWAPPED', 'LISTED', 'WXMR', 'STOCK', 'SMALL', 'TICKER'], {
              coinIds: { LISTED: 'big-chain' },
              symbols: { BRIDGED: 'DOGE', SWAPPED: 'Stellar', SMALL: 'CATE', TICKER: 'XLM' },
              names: {
                BRIDGED: 'Dogecoin',
                SWAPPED: 'XLM',
                WXMR: 'Wrapped Monero',
                STOCK: 'Acme - Example Securities',
                SMALL: 'Catecoin',
                TICKER: 'Extra Large Mouse',
              },
            })
          : [],
      ),
    );
    const getLargestCoins = vi.fn<CoingeckoClient['getLargestCoins']>(() =>
      Promise.resolve([
        { id: 'dogecoin', symbol: 'doge', name: 'Dogecoin', marketCapUsd: 20e9 },
        { id: 'stellar', symbol: 'xlm', name: 'Stellar', marketCapUsd: 8e9 },
        { id: 'big-chain', symbol: 'big', name: 'Big Chain', marketCapUsd: 600e6 },
        { id: 'catecoin', symbol: 'cate', name: 'Catecoin', marketCapUsd: 4e6 },
      ]),
    );

    // SMALL shares its name with a small coin, and TICKER only a large coin's ticker: both stay.
    await expect(
      discoverTokens(fakeClient({ screenPools, getLargestCoins }), 10),
    ).resolves.toStrictEqual(['SMALL', 'TICKER']);
  });

  it('drops unlisted mints that share a ticker, keeping the listed one', async () => {
    const symbols = { NBR1: 'NBR', NBR2: 'nbr', REAL: 'BONK', FAKE: 'BONK', SOLO: 'SOLO' };
    const screenPools = vi.fn<CoingeckoClient['screenPools']>((query) =>
      Promise.resolve(
        query.page === 1 && query.poolAgeHoursMin === undefined
          ? poolsFor(['NBR1', 'FAKE', 'NBR2', 'REAL', 'SOLO'], {
              coinIds: { REAL: 'bonk' },
              symbols,
            })
          : [],
      ),
    );

    await expect(discoverTokens(fakeClient({ screenPools }), 10)).resolves.toStrictEqual([
      'REAL',
      'SOLO',
    ]);
  });

  it('keeps the unlisted mint whose pool opened first, and drops look-alike copies', async () => {
    const zeroWidth = String.fromCodePoint(0x20_0b);
    const cyrillic = (point: number) => String.fromCodePoint(point);
    const screenPools = vi.fn<CoingeckoClient['screenPools']>((query) =>
      Promise.resolve(
        query.page === 1 && query.poolAgeHoursMin === undefined
          ? poolsFor(['NEW', 'OLD', 'LOOK', 'TWIN1', 'TWIN2'], {
              symbols: {
                OLD: 'GIGA',
                NEW: `GIGA${zeroWidth}`,
                LOOK: `GIG${cyrillic(0x4_10)}`,
                TWIN1: `M${cyrillic(0x4_1e)}G`,
                TWIN2: 'MOG',
              },
              openedAt: {
                OLD: '2026-01-01T00:00:00Z',
                NEW: '2026-12-01T00:00:00Z',
                LOOK: '2026-12-02T00:00:00Z',
              },
            })
          : [],
      ),
    );

    // TWIN1 and TWIN2 opened at the same time: nothing says which is real, so neither stays.
    await expect(discoverTokens(fakeClient({ screenPools }), 10)).resolves.toStrictEqual(['OLD']);
  });

  it('splits the limit evenly between segments', async () => {
    const screenPools = vi.fn<CoingeckoClient['screenPools']>((query) =>
      Promise.resolve(
        fullPage(`${query.poolAgeHoursMin === undefined ? 'new' : 'old'}${query.page}-`),
      ),
    );

    const tokens = await discoverTokens(fakeClient({ screenPools }), 25);

    expect(tokens.filter((address) => address.startsWith('old'))).toHaveLength(13);
    expect(tokens.filter((address) => address.startsWith('new'))).toHaveLength(12);
  });
});
