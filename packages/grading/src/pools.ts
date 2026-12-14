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
