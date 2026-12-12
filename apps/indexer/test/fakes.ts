import { vi } from 'vitest';

import type { CoingeckoClient } from '@notchx/coingecko';
import { flatCandles, pool, token } from '@notchx/grading/testing';

/** A Coingecko client whose every token is healthy and trades as base in one pool. */
export function fakeClient(overrides: Partial<CoingeckoClient> = {}): CoingeckoClient {
  return {
    screenPools: vi.fn<CoingeckoClient['screenPools']>(() => Promise.resolve([])),
    getTokenInfo: vi.fn<CoingeckoClient['getTokenInfo']>((_network, address) =>
      Promise.resolve(token({ address, symbol: address.slice(0, 4).toUpperCase() })),
    ),
    getTokenPools: vi.fn<CoingeckoClient['getTokenPools']>((_network, address) =>
      Promise.resolve([pool({ address: `${address}-pool`, baseTokenAddress: address })]),
    ),
    getPoolOhlcv: vi.fn<CoingeckoClient['getPoolOhlcv']>(() => Promise.resolve(flatCandles(30))),
    ...overrides,
  };
}

export function poolsFor(baseTokenAddresses: readonly string[]) {
  return baseTokenAddresses.map((address) =>
    pool({ address: `${address}-pool`, baseTokenAddress: address }),
  );
}
