import { describe, expect, it, vi } from 'vitest';

import type { CoingeckoClient } from '@notchx/coingecko';

import { fakeClient, poolsFor } from '../test/fakes.ts';

import { discoverTokens, SEGMENTS } from './discover.ts';

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

function fullPage(prefix: string) {
  return poolsFor(Array.from({ length: 20 }, (_, index) => `${prefix}${index}`));
}

describe('discoverTokens', () => {
  it('drops excluded mints and duplicates, keeping volume order', async () => {
    const screenPools = vi.fn<CoingeckoClient['screenPools']>(() =>
      Promise.resolve(poolsFor(['AAA', USDC, 'BBB', 'AAA'])),
    );

    await expect(discoverTokens(fakeClient({ screenPools }), 10)).resolves.toStrictEqual([
      'AAA',
      'BBB',
    ]);
    expect(screenPools).toHaveBeenNthCalledWith(1, { ...SEGMENTS[0].filters, page: 1 });
    expect(screenPools).toHaveBeenNthCalledWith(2, { ...SEGMENTS[1].filters, page: 1 });
  });

  it('splits the limit evenly between segments', async () => {
    const screenPools = vi
      .fn<CoingeckoClient['screenPools']>()
      .mockResolvedValueOnce(fullPage('old-'))
      .mockResolvedValueOnce(fullPage('new-'));

    const tokens = await discoverTokens(fakeClient({ screenPools }), 25);

    expect(tokens.filter((address) => address.startsWith('old-'))).toHaveLength(13);
    expect(tokens.filter((address) => address.startsWith('new-'))).toHaveLength(12);
  });
});
