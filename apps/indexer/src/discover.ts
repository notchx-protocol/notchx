import type { CoingeckoClient, ScreenedPool } from '@notchx/coingecko';

/**
 * Coingecko categories outside the long tail: their risk sits with an issuer, a bridge or a
 * staking pool, which the NotchX factors do not measure.
 */
export const EXCLUDED_CATEGORIES = [
  'stablecoins',
  'wrapped-tokens',
  'bridged-tokens',
  'tokenized-products',
  'liquid-staking-tokens',
] as const;

const POOL_FILTERS = {
  network: 'solana',
  reserveUsdMin: 25_000,
  volumeUsd24hMin: 25_000,
  fdvUsdMax: 500_000_000,
  sort: 'h24_volume_usd_desc',
} as const;

const MONTH_HOURS = 720;

/**
 * The rated universe: actively traded Solana pools with real liquidity, below $500M FDV,
 * split evenly between established tokens (pool at least 30 days old) and new launches.
 * Volume alone would fill the list with launches too young to rate.
 */
export const SEGMENTS = [
  { id: 'established', filters: { ...POOL_FILTERS, poolAgeHoursMin: MONTH_HOURS } },
  { id: 'new', filters: { ...POOL_FILTERS, poolAgeHoursMax: MONTH_HOURS } },
] as const;

const PAGES = [1, 2, 3, 4, 5];

/** All pages of one segment, fetched concurrently, in volume order. */
async function screenSegment(
  client: CoingeckoClient,
  segment: (typeof SEGMENTS)[number],
): Promise<ScreenedPool[]> {
  const pages = await Promise.all(
    PAGES.map((page) => client.screenPools({ ...segment.filters, page })),
  );
  return pages.flat();
}

/**
 * Mints that reuse a ticker another screened mint also uses, without a Coingecko listing.
 * Copycats launch under a known ticker; when no listing says which mint is real, none is.
 */
function tickerCopies(pools: readonly ScreenedPool[]): Set<string> {
  // A pool without a ticker groups only with its own mint.
  const byTicker = Map.groupBy(
    pools,
    (pool) => pool.baseTokenSymbol?.toUpperCase() ?? pool.baseTokenAddress,
  );
  const copies = new Set<string>();
  for (const group of byTicker.values()) {
    if (new Set(group.map((pool) => pool.baseTokenAddress)).size < 2) {
      continue;
    }
    for (const pool of group) {
      if (pool.baseTokenCoinId === null) {
        copies.add(pool.baseTokenAddress);
      }
    }
  }
  return copies;
}

async function excludedCoinIds(client: CoingeckoClient): Promise<Set<string>> {
  const lists = await Promise.all(
    EXCLUDED_CATEGORIES.map((category) => client.getCategoryCoinIds(category)),
  );
  return new Set(lists.flat());
}

/**
 * Base tokens of the most traded long-tail pools, segment by segment, most traded first,
 * without excluded categories or ticker copies.
 */
export async function discoverTokens(client: CoingeckoClient, limit: number): Promise<string[]> {
  const [excluded, segments] = await Promise.all([
    excludedCoinIds(client),
    Promise.all(SEGMENTS.map((segment) => screenSegment(client, segment))),
  ]);
  const copies = tickerCopies(segments.flat());
  const found = new Set<string>();
  const perSegment = Math.ceil(limit / SEGMENTS.length);
  for (const pools of segments) {
    const target = Math.min(limit, found.size + perSegment);
    for (const pool of pools) {
      const isExcluded =
        copies.has(pool.baseTokenAddress) ||
        (pool.baseTokenCoinId !== null && excluded.has(pool.baseTokenCoinId));
      if (!isExcluded && found.size < target) {
        found.add(pool.baseTokenAddress);
      }
    }
  }
  return [...found];
}
