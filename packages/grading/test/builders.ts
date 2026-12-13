import type { Candle, TokenInfo, TokenPool } from '@notchx/coingecko';

/** Synthetic inputs for tests. Defaults describe a healthy, established token. */
export const AS_OF = new Date('2026-12-12T00:00:00Z');

const DAY_SECONDS = 86_400;

export function token(overrides: Partial<TokenInfo> = {}): TokenInfo {
  return {
    address: 'Mint1111111111111111111111111111111111111111',
    name: 'Example',
    symbol: 'EXM',
    decimals: 6,
    coingeckoCoinId: null,
    imageUrl: null,
    largeImageUrl: null,
    websites: [],
    twitterHandle: null,
    telegramHandle: null,
    discordUrl: null,
    farcasterUrl: null,
    description: null,
    categories: [],
    gtScore: null,
    gtScoreDetails: null,
    gtVerified: false,
    holderCount: 100_000,
    top10HolderPercent: 10,
    holdersUpdatedAt: null,
    mintAuthority: 'revoked',
    freezeAuthority: 'revoked',
    honeypot: 'no',
    developerHoldingPercent: 0,
    ...overrides,
  };
}

export function pool(overrides: Partial<TokenPool> = {}): TokenPool {
  return {
    address: 'Pool1111111111111111111111111111111111111111',
    name: 'EXM / SOL',
    dexId: 'orca',
    baseTokenAddress: 'Mint1111111111111111111111111111111111111111',
    quoteTokenAddress: 'So11111111111111111111111111111111111111112',
    createdAt: '2025-12-12T00:00:00Z',
    baseTokenPriceUsd: 1,
    reserveUsd: 10_000_000,
    fdvUsd: 100_000_000,
    marketCapUsd: 100_000_000,
    volumeUsd24h: 5_000_000,
    priceChangePercent24h: 0,
    transactions24h: { buys: 40_000, sells: 40_000, buyers: 25_000, sellers: 25_000 },
    ...overrides,
  };
}

/** One candle per day ending at AS_OF, with the given closes (oldest first). */
export function dailyCandles(closes: readonly number[]): Candle[] {
  const end = AS_OF.getTime() / 1000;
  return closes.map((close, index) => ({
    timestamp: end - (closes.length - 1 - index) * DAY_SECONDS,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1000,
  }));
}

export function flatCandles(days: number, price = 1): Candle[] {
  return dailyCandles(Array.from({ length: days }, () => price));
}
