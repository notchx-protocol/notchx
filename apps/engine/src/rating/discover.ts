import type { CoingeckoClient, ScreenedPool } from '@notchx/coingecko';
import { tickerKey } from '@notchx/grading';

/**
 * Coingecko categories outside the long tail: their risk sits with an issuer, a bridge or a
 * staking pool, which the NotchX factors do not measure.
 */
export const EXCLUDED_CATEGORIES = [
  'stablecoins',
  'yield-bearing-stablecoins',
  'wrapped-tokens',
  'bridged-tokens',
  'tokenized-products',
  'liquid-staking-tokens',
] as const;

/** Names of wrapped and tokenized assets: their unlisted mints have no category to go by. */
const ISSUED_ASSET = /\b(?:wrapped|tokenized|securities)\b/iu;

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

/** 20 pools a page: one token has several, so half the universe needs about ten pages. */
const PAGES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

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

/** When a pool opened; unknown dates count as the newest. */
const openedAt = (pool: ScreenedPool) => Date.parse(pool.createdAt ?? '') || Infinity;

/** The one mint whose oldest pool opened first, or undefined on a tie. */
function firstMint(pools: readonly ScreenedPool[]): string | undefined {
  const opened = new Map<string, number>();
  for (const pool of pools) {
    opened.set(
      pool.baseTokenAddress,
      Math.min(opened.get(pool.baseTokenAddress) ?? Infinity, openedAt(pool)),
    );
  }
  const [first, second] = [...opened].toSorted((left, right) => left[1] - right[1]);
  return first === undefined || first[1] === Infinity || first[1] === second?.[1]
    ? undefined
    : first[0];
}

/**
 * Mints that reuse a ticker another screened mint also uses (see `tickerKey`), without a
 * Coingecko listing. Copycats launch under a known ticker after the original: when a listing
 * names the real mint, every unlisted one is a copy; otherwise the mint whose pool opened first
 * keeps its place, so a newcomer can't push an incumbent out.
 */
function tickerCopies(pools: readonly ScreenedPool[]): Set<string> {
  // A pool without a ticker groups only with its own mint.
  const byTicker = Map.groupBy(pools, (pool) =>
    pool.baseTokenSymbol === null || tickerKey(pool.baseTokenSymbol) === ''
      ? pool.baseTokenAddress
      : tickerKey(pool.baseTokenSymbol),
  );
  const copies = new Set<string>();
  for (const group of byTicker.values()) {
    if (new Set(group.map((pool) => pool.baseTokenAddress)).size < 2) {
      continue;
    }
    const original = group.some((pool) => pool.baseTokenCoinId !== null)
      ? undefined
      : firstMint(group);
    for (const pool of group) {
      if (pool.baseTokenCoinId === null && pool.baseTokenAddress !== original) {
        copies.add(pool.baseTokenAddress);
      }
    }
  }
  return copies;
}

const coinKey = (first: string, second: string) => `${tickerKey(first)}|${tickerKey(second)}`;

/**
 * Whether a pool's base token is outside the long tail. A coin above the FDV cap is out even when
 * its mint on Solana is small: a bridged mint's FDV counts only the supply that crossed. Such
 * mints are often unlisted, so they are known by the coin's ticker and name; a copy of a large
 * coin goes the same way.
 */
async function notLongTail(client: CoingeckoClient): Promise<(pool: ScreenedPool) => boolean> {
  const [coins, ...categories] = await Promise.all([
    client.getLargestCoins(),
    ...EXCLUDED_CATEGORIES.map((category) => client.getCategoryCoinIds(category)),
  ]);
  const large = coins.filter((coin) => (coin.marketCapUsd ?? 0) > POOL_FILTERS.fdvUsdMax);
  const ids = new Set([...categories.flat(), ...large.map((coin) => coin.id)]);
  // In either order: some mints swap the ticker and the name.
  const keys = new Set(
    large.flatMap(({ symbol, name }) => [coinKey(symbol, name), coinKey(name, symbol)]),
  );
  return ({ baseTokenCoinId, baseTokenName, baseTokenSymbol }) =>
    baseTokenCoinId === null
      ? ISSUED_ASSET.test(baseTokenName ?? '') ||
        keys.has(coinKey(baseTokenSymbol ?? '', baseTokenName ?? ''))
      : ids.has(baseTokenCoinId);
}

/**
 * Base tokens of the most traded long-tail pools, segment by segment, most traded first,
 * without assets outside the long tail or ticker copies.
 */
export async function discoverTokens(client: CoingeckoClient, limit: number): Promise<string[]> {
  const [isOutside, segments] = await Promise.all([
    notLongTail(client),
    Promise.all(SEGMENTS.map((segment) => screenSegment(client, segment))),
  ]);
  const copies = tickerCopies(segments.flat());
  const found = new Set<string>();
  const perSegment = Math.ceil(limit / SEGMENTS.length);
  for (const pools of segments) {
    const target = Math.min(limit, found.size + perSegment);
    for (const pool of pools) {
      if (found.size < target && !copies.has(pool.baseTokenAddress) && !isOutside(pool)) {
        found.add(pool.baseTokenAddress);
      }
    }
  }
  return [...found];
}
