import type { CoingeckoClient, TokenPool } from '@notchx/coingecko';

/** Majors, stablecoins and liquid-staking tokens. They are not the long tail. */
export const EXCLUDED_MINTS: ReadonlySet<string> = new Set([
  'So11111111111111111111111111111111111111112', // Wrapped SOL
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', // PYUSD
  'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn', // JitoSOL
  'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So', // mSOL
]);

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

const PAGES = [1, 2, 3];

/** All pages of one segment, fetched concurrently, in volume order. */
async function screenSegment(
  client: CoingeckoClient,
  segment: (typeof SEGMENTS)[number],
): Promise<TokenPool[]> {
  const pages = await Promise.all(
    PAGES.map((page) => client.screenPools({ ...segment.filters, page })),
  );
  return pages.flat();
}

/** Base tokens of the most traded long-tail pools, segment by segment, most traded first. */
export async function discoverTokens(client: CoingeckoClient, limit: number): Promise<string[]> {
  const segments = await Promise.all(SEGMENTS.map((segment) => screenSegment(client, segment)));
  const found = new Set<string>();
  const perSegment = Math.ceil(limit / SEGMENTS.length);
  for (const pools of segments) {
    const target = Math.min(limit, found.size + perSegment);
    for (const pool of pools) {
      if (found.size < target && !EXCLUDED_MINTS.has(pool.baseTokenAddress)) {
        found.add(pool.baseTokenAddress);
      }
    }
  }
  return [...found];
}
