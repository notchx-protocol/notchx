import type { TokenPool } from '@notchx/coingecko';

/**
 * Counter-assets a pool must trade the token against to count: SOL, USDC and USDT. A pool
 * against any other token reports a reserve its issuer may control, so it is no proof of exits.
 */
export const QUOTE_ASSETS: ReadonlySet<string> = new Set([
  'So11111111111111111111111111111111111111112',
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY2SVDcs5f8Zz8rs',
]);

/** The pools that trade `address` against one of the QUOTE_ASSETS, whichever side it is on. */
export function qualifiedPools(address: string, pools: readonly TokenPool[]): TokenPool[] {
  return pools.filter((pool) =>
    QUOTE_ASSETS.has(
      pool.baseTokenAddress === address ? pool.quoteTokenAddress : pool.baseTokenAddress,
    ),
  );
}

/**
 * The deepest pool that trades the token as its base against SOL, USDC or USDT, so prices and
 * candles are the token's and come from a market its issuer can't price alone.
 */
export function mainPool(address: string, pools: readonly TokenPool[]): TokenPool | undefined {
  return qualifiedPools(address, pools)
    .filter((pool) => pool.baseTokenAddress === address)
    .toSorted((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0))[0];
}
