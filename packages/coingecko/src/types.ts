/**
 * Whether a token authority can still act.
 * `revoked` means Coingecko reports no authority; `unknown` means the field was missing.
 */
export type AuthorityStatus = 'revoked' | 'active' | 'unknown';

export type HoneypotStatus = 'yes' | 'no' | 'unknown';

export interface GtScoreDetails {
  readonly pool: number;
  readonly transaction: number;
  readonly creation: number;
  readonly info: number;
  readonly holders: number;
}

export interface TokenInfo {
  readonly address: string;
  readonly name: string;
  readonly symbol: string;
  readonly decimals: number | null;
  readonly coingeckoCoinId: string | null;
  /** Logos, from Coingecko's image hosts only: small for lists, large for headers. */
  readonly imageUrl: string | null;
  readonly largeImageUrl: string | null;
  /** http(s) URLs only. */
  readonly websites: readonly string[];
  readonly twitterHandle: string | null;
  readonly telegramHandle: string | null;
  readonly discordUrl: string | null;
  readonly farcasterUrl: string | null;
  readonly description: string | null;
  readonly categories: readonly string[];
  /** GeckoTerminal trust score, 0–100. */
  readonly gtScore: number | null;
  readonly gtScoreDetails: GtScoreDetails | null;
  readonly gtVerified: boolean;
  readonly holderCount: number | null;
  /** Share of supply held by the top 10 holders, in percent. */
  readonly top10HolderPercent: number | null;
  readonly holdersUpdatedAt: string | null;
  readonly mintAuthority: AuthorityStatus;
  readonly freezeAuthority: AuthorityStatus;
  readonly honeypot: HoneypotStatus;
  readonly developerHoldingPercent: number | null;
}

export interface TradeCounts {
  readonly buys: number;
  readonly sells: number;
  readonly buyers: number;
  readonly sellers: number;
}

export interface TokenPool {
  readonly address: string;
  readonly name: string;
  readonly dexId: string;
  readonly baseTokenAddress: string;
  readonly quoteTokenAddress: string;
  readonly createdAt: string | null;
  readonly baseTokenPriceUsd: number | null;
  readonly reserveUsd: number | null;
  readonly fdvUsd: number | null;
  readonly marketCapUsd: number | null;
  readonly volumeUsd24h: number | null;
  readonly priceChangePercent24h: number | null;
  readonly transactions24h: TradeCounts;
}

/** A token's USD price from its most liquid pool. */
export interface TokenPrice {
  readonly address: string;
  readonly priceUsd: number | null;
  readonly imageUrl: string | null;
}

/** A pool from the megafilter, with the Coingecko coin ID of its base token if it has one. */
export interface ScreenedPool extends TokenPool {
  readonly baseTokenCoinId: string | null;
  readonly baseTokenName: string | null;
  readonly baseTokenSymbol: string | null;
}

/** A coin as Coingecko lists it, across every chain. */
export interface ListedCoin {
  readonly id: string;
  readonly symbol: string;
  readonly name: string;
  readonly marketCapUsd: number | null;
}

export type OhlcvTimeframe = 'day' | 'hour' | 'minute';

export interface OhlcvQuery {
  readonly timeframe: OhlcvTimeframe;
  /** Candle size multiplier: day 1; hour 1, 4, 12; minute 1, 5, 15. */
  readonly aggregate?: number;
  /** Return candles before this Unix time, in seconds. */
  readonly beforeTimestamp?: number;
  /** Number of candles, up to 1000. */
  readonly limit?: number;
}

export interface Candle {
  /** Candle open time, Unix seconds. */
  readonly timestamp: number;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  /** Volume in USD. */
  readonly volume: number;
}

/** Filters for the onchain pool screener (megafilter; Analyst plan and above). */
export interface PoolScreenQuery {
  readonly network: string;
  readonly reserveUsdMin?: number;
  readonly volumeUsd24hMin?: number;
  readonly fdvUsdMax?: number;
  /** Pool age bounds, in hours. */
  readonly poolAgeHoursMin?: number;
  readonly poolAgeHoursMax?: number;
  readonly sort?: 'h24_volume_usd_desc' | 'h24_trending' | 'h6_trending' | 'reserve_in_usd_desc';
  readonly page?: number;
}
