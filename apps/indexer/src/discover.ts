import type { CoingeckoClient } from '@notchx/coingecko';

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

const MAX_PAGES = 3;
const PAGE_SIZE = 20;

type Segment = (typeof SEGMENTS)[number];

/** Adds the segment's base tokens to `found` until it holds `target` tokens or pages run out. */
async function collectSegment(
  client: CoingeckoClient,
  segment: Segment,
  found: Set<string>,
  target: number,
): Promise<void> {
  for (let page = 1; page <= MAX_PAGES && found.size < target; page += 1) {
    const pools = await client.screenPools({ ...segment.filters, page });
    for (const pool of pools) {
      if (found.size < target && !EXCLUDED_MINTS.has(pool.baseTokenAddress)) {
        found.add(pool.baseTokenAddress);
      }
    }
    if (pools.length < PAGE_SIZE) {
      return;
    }
  }
}

/** Base tokens of the most traded long-tail pools, segment by segment, most traded first. */
export async function discoverTokens(client: CoingeckoClient, limit: number): Promise<string[]> {
  const found = new Set<string>();
  const perSegment = Math.ceil(limit / SEGMENTS.length);
  for (const segment of SEGMENTS) {
    await collectSegment(client, segment, found, Math.min(limit, found.size + perSegment));
  }
  return [...found];
}
