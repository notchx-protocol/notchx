import { describe, expect, it, vi } from 'vitest';

import type { CoingeckoClient } from '@notchx/coingecko';

import { fakeClient, poolsFor } from '../test/fakes.ts';

import { discoverTokens, EXCLUDED_CATEGORIES, SEGMENTS } from './discover.ts';

function fullPage(prefix: string) {
  return poolsFor(Array.from({ length: 20 }, (_, index) => `${prefix}${index}`));
}

describe('discoverTokens', () => {
  it('drops excluded categories and duplicates, keeping volume order', async () => {
    const screenPools = vi.fn<CoingeckoClient['screenPools']>((query) =>
      Promise.resolve(
        query.page === 1 ? poolsFor(['AAA', 'USDC', 'BBB', 'AAA'], { USDC: 'usd-coin' }) : [],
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
      expect(screenPools).toHaveBeenCalledWith({ ...segment.filters, page: 5 });
    }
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
