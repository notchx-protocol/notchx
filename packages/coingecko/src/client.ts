import { z } from 'zod';

import { CoingeckoError } from './errors.ts';
import {
  coinIdsSchema,
  errorBodySchema,
  listedCoinsSchema,
  ohlcvSchema,
  screenedPoolsSchema,
  tokenInfoSchema,
  tokenPoolsSchema,
  tokenPricesSchema,
} from './schemas.ts';

import type {
  Candle,
  ListedCoin,
  OhlcvQuery,
  PoolScreenQuery,
  ScreenedPool,
  TokenInfo,
  TokenPool,
  TokenPrice,
} from './types.ts';

const DEFAULT_BASE_URL = 'https://pro-api.coingecko.com/api/v3';
const DEFAULT_TIMEOUT_MS = 10_000;
/** Network IDs, addresses and timeframes. Rejects `/`, `..`, `?` and `#`. */
const PATH_SEGMENT = /^[\w-]+$/;

const MARKETS_PAGE_SIZE = 250;
/** A guard: the largest category (tokenized assets) fits in 10 pages. */
const MAX_MARKETS_PAGES = 40;
/** Addresses per tokens/multi request on the Analyst plan. */
export const TOKENS_PER_REQUEST = 50;

export interface CoingeckoClientOptions {
  /** Coingecko Pro API key. Server-side only: never ship it to a browser. */
  readonly apiKey: string;
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  /** Replaces the global fetch, for tests. */
  readonly fetch?: typeof fetch;
}

export interface CoingeckoClient {
  getTokenInfo(network: string, address: string): Promise<TokenInfo>;
  /** Prices for any number of tokens, 50 per request. Addresses GeckoTerminal lacks are left out. */
  getTokenPrices(network: string, addresses: readonly string[]): Promise<TokenPrice[]>;
  /** The token's top 20 pools by liquidity (first page). */
  getTokenPools(network: string, address: string): Promise<TokenPool[]>;
  /** Pools matching the filters across GeckoTerminal, 20 per page. */
  screenPools(query: PoolScreenQuery): Promise<ScreenedPool[]>;
  /** IDs of every coin in a Coingecko category, e.g. `stablecoins`. */
  getCategoryCoinIds(category: string): Promise<string[]>;
  /** The 250 largest coins by market cap, largest first. */
  getLargestCoins(): Promise<ListedCoin[]>;
  /** USD candles for a pool, oldest first. */
  getPoolOhlcv(network: string, poolAddress: string, query: OhlcvQuery): Promise<Candle[]>;
}

/** Invalid arguments reject with a RangeError before any request is sent. */
function segment(value: string): string {
  if (!PATH_SEGMENT.test(value)) {
    throw new RangeError(`Invalid path segment: ${JSON.stringify(value)}`);
  }
  return value;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** Retry-After in whole seconds; the HTTP-date form is ignored. */
function parseRetryAfter(header: string | null): number | null {
  return header !== null && /^\d+$/.test(header) ? Number(header) : null;
}

export function createCoingeckoClient(options: CoingeckoClientOptions): CoingeckoClient {
  const {
    apiKey,
    baseUrl = DEFAULT_BASE_URL,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    fetch: fetchImpl = fetch,
  } = options;

  async function request<T>(
    path: string,
    schema: z.ZodType<T>,
    query: Record<string, number | string | undefined> = {},
  ): Promise<T> {
    const url = new URL(`${baseUrl}${path}`);
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined) {
        url.searchParams.set(name, String(value));
      }
    }

    let response: Response;
    let text: string;
    try {
      response = await fetchImpl(url, {
        // The key travels in a header so it never appears in URLs, logs or error messages.
        headers: { accept: 'application/json', 'x-cg-pro-api-key': apiKey },
        signal: AbortSignal.timeout(timeoutMs),
      });
      text = await response.text();
    } catch (error) {
      const isTimeout = error instanceof Error && error.name === 'TimeoutError';
      throw new CoingeckoError(
        {
          kind: isTimeout ? 'timeout' : 'network',
          message: isTimeout
            ? `Coingecko did not respond within ${timeoutMs} ms.`
            : 'Could not reach Coingecko.',
          path,
        },
        { cause: error },
      );
    }

    const body = parseJson(text);
    if (!response.ok) {
      const detail = errorBodySchema.safeParse(body).data ?? response.statusText;
      throw new CoingeckoError({
        kind: response.status === 429 ? 'rate_limited' : 'http',
        message: `Coingecko responded ${response.status}: ${detail}`,
        path,
        status: response.status,
        retryAfterSeconds: parseRetryAfter(response.headers.get('retry-after')),
      });
    }

    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new CoingeckoError(
        {
          kind: 'invalid_response',
          message: `Unexpected response from Coingecko:\n${z.prettifyError(parsed.error)}`,
          path,
          status: response.status,
        },
        { cause: parsed.error },
      );
    }
    return parsed.data;
  }

  /** Pages through `/coins/markets` until a short page. */
  async function categoryCoinIds(category: string, page: number): Promise<string[]> {
    const ids = await request('/coins/markets', coinIdsSchema, {
      vs_currency: 'usd',
      category,
      per_page: MARKETS_PAGE_SIZE,
      page,
    });
    return ids.length < MARKETS_PAGE_SIZE || page >= MAX_MARKETS_PAGES
      ? ids
      : [...ids, ...(await categoryCoinIds(category, page + 1))];
  }

  return {
    async getTokenInfo(network, address) {
      return request(
        `/onchain/networks/${segment(network)}/tokens/${segment(address)}/info`,
        tokenInfoSchema,
      );
    },
    async getTokenPrices(network, addresses) {
      const batches: string[][] = [];
      for (let start = 0; start < addresses.length; start += TOKENS_PER_REQUEST) {
        batches.push(
          addresses.slice(start, start + TOKENS_PER_REQUEST).map((item) => segment(item)),
        );
      }
      // One request at a time: the number of batches grows with every token ever rated.
      const prices: TokenPrice[] = [];
      for (const batch of batches) {
        prices.push(
          // eslint-disable-next-line no-await-in-loop -- sequential on purpose, to stay under the rate limit.
          ...(await request(
            `/onchain/networks/${segment(network)}/tokens/multi/${batch.join(',')}`,
            tokenPricesSchema,
          )),
        );
      }
      return prices;
    },
    async getTokenPools(network, address) {
      return request(
        `/onchain/networks/${segment(network)}/tokens/${segment(address)}/pools`,
        tokenPoolsSchema,
      );
    },
    async screenPools(query) {
      return request('/onchain/pools/megafilter', screenedPoolsSchema, {
        networks: segment(query.network),
        reserve_in_usd_min: query.reserveUsdMin,
        h24_volume_usd_min: query.volumeUsd24hMin,
        fdv_usd_max: query.fdvUsdMax,
        pool_created_hour_min: query.poolAgeHoursMin,
        pool_created_hour_max: query.poolAgeHoursMax,
        sort: query.sort,
        page: query.page,
        include: 'base_token',
      });
    },
    async getCategoryCoinIds(category) {
      return categoryCoinIds(segment(category), 1);
    },
    async getLargestCoins() {
      return request('/coins/markets', listedCoinsSchema, {
        vs_currency: 'usd',
        order: 'market_cap_desc',
        per_page: MARKETS_PAGE_SIZE,
      });
    },
    async getPoolOhlcv(network, poolAddress, query) {
      return request(
        `/onchain/networks/${segment(network)}/pools/${segment(poolAddress)}/ohlcv/${segment(query.timeframe)}`,
        ohlcvSchema,
        {
          aggregate: query.aggregate,
          before_timestamp: query.beforeTimestamp,
          limit: query.limit,
          currency: 'usd',
        },
      );
    },
  };
}
