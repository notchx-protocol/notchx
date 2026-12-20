import { vi } from 'vitest';

import type { CoingeckoClient, ScreenedPool } from '@notchx/coingecko';
import { flatCandles, pool, token } from '@notchx/grading/testing';

/** A Coingecko client whose every token is healthy and trades as base in one pool. */
export function fakeClient(overrides: Partial<CoingeckoClient> = {}): CoingeckoClient {
  return {
    screenPools: vi.fn<CoingeckoClient['screenPools']>(() => Promise.resolve([])),
    getCategoryCoinIds: vi.fn<CoingeckoClient['getCategoryCoinIds']>(() => Promise.resolve([])),
    getLargestCoins: vi.fn<CoingeckoClient['getLargestCoins']>(() => Promise.resolve([])),
    getTokenInfo: vi.fn<CoingeckoClient['getTokenInfo']>((_network, address) =>
      Promise.resolve(token({ address, symbol: address.slice(0, 4).toUpperCase() })),
    ),
    getTokenPools: vi.fn<CoingeckoClient['getTokenPools']>((_network, address) =>
      Promise.resolve([pool({ address: `${address}-pool`, baseTokenAddress: address })]),
    ),
    getPoolOhlcv: vi.fn<CoingeckoClient['getPoolOhlcv']>(() => Promise.resolve(flatCandles(30))),
    getTokenPrices: vi.fn<CoingeckoClient['getTokenPrices']>((_network, addresses) =>
      Promise.resolve(addresses.map((address) => ({ address, priceUsd: 2, imageUrl: null }))),
    ),
    ...overrides,
  };
}

/** Screened pools whose base tokens have no Coingecko coin ID unless one is given. */
export function poolsFor(
  baseTokenAddresses: readonly string[],
  {
    coinIds = {},
    names = {},
    symbols = {},
    openedAt = {},
  }: {
    readonly coinIds?: Readonly<Record<string, string>>;
    readonly names?: Readonly<Record<string, string>>;
    readonly symbols?: Readonly<Record<string, string>>;
    /** Pool creation times; the builder's default otherwise. */
    readonly openedAt?: Readonly<Record<string, string>>;
  } = {},
): ScreenedPool[] {
  return baseTokenAddresses.map((address) => ({
    ...pool({
      address: `${address}-pool`,
      baseTokenAddress: address,
      ...(openedAt[address] !== undefined && { createdAt: openedAt[address] }),
    }),
    baseTokenCoinId: coinIds[address] ?? null,
    baseTokenName: names[address] ?? address,
    baseTokenSymbol: symbols[address] ?? address,
  }));
}
