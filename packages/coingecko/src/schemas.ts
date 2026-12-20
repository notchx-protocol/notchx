import { z } from 'zod';

import type {
  AuthorityStatus,
  Candle,
  HoneypotStatus,
  ListedCoin,
  ScreenedPool,
  TokenInfo,
  TokenPool,
  TokenPrice,
} from './types.ts';

/** Characters of a plain or exponent decimal. `Number()` alone would also accept hex and blanks. */
const DECIMAL_CHARACTERS = /^[\d+.e-]+$/i;

const decimalString = z
  .string()
  .refine((value) => DECIMAL_CHARACTERS.test(value) && Number.isFinite(Number(value)), {
    error: 'Expected a finite decimal string',
  });

/**
 * Coingecko sends most onchain amounts as decimal strings. `null`, a missing field or an empty
 * string mean "unknown"; anything else that is not a finite decimal is a contract violation.
 */
export const decimal = z
  .union([z.number(), decimalString, z.literal('')])
  .nullish()
  .transform((value): number | null =>
    value === null || value === undefined || value === '' ? null : Number(value),
  );

/** Coingecko reports a revoked authority as the string `"no"`, an active one as its address. */
const authority = z
  .string()
  .nullish()
  .transform((value): AuthorityStatus => {
    if (value === null || value === undefined) {
      return 'unknown';
    }
    return value === 'no' ? 'revoked' : 'active';
  });

const honeypot = z
  .string()
  .nullish()
  .transform((value): HoneypotStatus => (value === 'yes' || value === 'no' ? value : 'unknown'));

/** JSON:API envelope used by every onchain endpoint: `{ data: { attributes } }`. */
function resource<Attributes extends z.ZodType>(attributes: Attributes) {
  return z.object({ data: z.object({ attributes }) });
}

// Token info

const gtScoreDetails = z.object({
  pool: z.number(),
  transaction: z.number(),
  creation: z.number(),
  info: z.number(),
  holders: z.number(),
});

const holderDistribution = z.object({ top_10: decimal });

const holders = z.object({
  count: z.number().int().nullish(),
  distribution_percentage: holderDistribution.nullish(),
  last_updated: z.string().nullish(),
});

// Token metadata is unvetted unless the token is GT Verified, so links and logos are filtered.

/** Hosts Coingecko serves token logos from. Others could track visitors or serve anything. */
const IMAGE_HOSTS = new Set([
  'coin-images.coingecko.com',
  'assets.coingecko.com',
  'assets.geckoterminal.com',
]);
const HANDLE = /^\w{1,64}$/;
const DESCRIPTION_MAX_LENGTH = 2000;
const NAME_MAX_LENGTH = 64;
const SYMBOL_MAX_LENGTH = 16;

/** An https logo URL on a Coingecko image host, or null. */
export function safeImageUrl(value: string | null | undefined): string | null {
  const url = URL.parse(value?.trim() ?? '');
  return url?.protocol === 'https:' && IMAGE_HOSTS.has(url.hostname) ? url.href : null;
}

/** An https URL, or null: no `javascript:`, plain http or other schemes reach an `href`. */
export function safeLinkUrl(value: string | null | undefined): string | null {
  const url = URL.parse(value?.trim() ?? '');
  return url?.protocol === 'https:' ? url.href : null;
}

/** A bare X or Telegram handle, also from `@name` or a profile URL's last segment, or null. */
export function safeHandle(value: string | null | undefined): string | null {
  const handle = value
    ?.trim()
    .split('/')
    .findLast((part) => part !== '')
    ?.replace(/^@/, '');
  return handle !== undefined && HANDLE.test(handle) ? handle : null;
}

/**
 * A token's name or ticker as plain, short text: control characters become spaces, invisible
 * format characters (bidi overrides, zero-width) are dropped, and it is cut to `max` characters.
 * Anyone can name a token, and the name reaches people and AI agents.
 */
export function safeLabel(value: string, max: number): string {
  const text = value
    .replaceAll(/\p{Cc}/gu, ' ')
    .replaceAll(/\p{Cf}/gu, '')
    .replaceAll(/\s+/g, ' ')
    .trim();
  const characters = [...new Intl.Segmenter().segment(text)].map(({ segment }) => segment);
  return characters.slice(0, max).join('').trim();
}

function safeDescription(value: string | null | undefined): string | null {
  const description = value?.trim();
  return description === undefined || description === ''
    ? null
    : description.slice(0, DESCRIPTION_MAX_LENGTH);
}

const imageSizes = z.object({
  thumb: z.string().nullish(),
  small: z.string().nullish(),
  large: z.string().nullish(),
});

const tokenAttributes = z.object({
  address: z.string(),
  name: z.string(),
  symbol: z.string(),
  decimals: z.number().int().nullish(),
  coingecko_coin_id: z.string().nullish(),
  image_url: z.string().nullish(),
  image: imageSizes.nullish(),
  websites: z.array(z.string()).nullish(),
  twitter_handle: z.string().nullish(),
  telegram_handle: z.string().nullish(),
  discord_url: z.string().nullish(),
  farcaster_url: z.string().nullish(),
  description: z.string().nullish(),
  categories: z.array(z.string()).nullish(),
  gt_score: z.number().nullish(),
  gt_score_details: gtScoreDetails.nullish(),
  gt_verified: z.boolean().nullish(),
  holders: holders.nullish(),
  mint_authority: authority,
  freeze_authority: authority,
  is_honeypot: honeypot,
  developer_holding_percentage: decimal,
});

function toTokenInfo(attributes: z.output<typeof tokenAttributes>): TokenInfo {
  return {
    address: attributes.address,
    name: safeLabel(attributes.name, NAME_MAX_LENGTH),
    symbol: safeLabel(attributes.symbol, SYMBOL_MAX_LENGTH),
    decimals: attributes.decimals ?? null,
    coingeckoCoinId: attributes.coingecko_coin_id ?? null,
    imageUrl: safeImageUrl(attributes.image?.small ?? attributes.image_url),
    largeImageUrl: safeImageUrl(attributes.image?.large ?? attributes.image_url),
    websites: (attributes.websites ?? []).flatMap((website) => safeLinkUrl(website) ?? []),
    twitterHandle: safeHandle(attributes.twitter_handle),
    telegramHandle: safeHandle(attributes.telegram_handle),
    discordUrl: safeLinkUrl(attributes.discord_url),
    farcasterUrl: safeLinkUrl(attributes.farcaster_url),
    description: safeDescription(attributes.description),
    categories: attributes.categories ?? [],
    gtScore: attributes.gt_score ?? null,
    gtScoreDetails: attributes.gt_score_details ?? null,
    gtVerified: attributes.gt_verified ?? false,
    holderCount: attributes.holders?.count ?? null,
    top10HolderPercent: attributes.holders?.distribution_percentage?.top_10 ?? null,
    holdersUpdatedAt: attributes.holders?.last_updated ?? null,
    mintAuthority: attributes.mint_authority,
    freezeAuthority: attributes.freeze_authority,
    honeypot: attributes.is_honeypot,
    developerHoldingPercent: attributes.developer_holding_percentage,
  };
}

export const tokenInfoSchema = resource(tokenAttributes).transform(({ data }) =>
  toTokenInfo(data.attributes),
);

// Token pools

const tradeCounts = z.object({
  buys: z.number().int(),
  sells: z.number().int(),
  buyers: z.number().int(),
  sellers: z.number().int(),
});

const last24Hours = z.object({ h24: decimal });

const poolAttributes = z.object({
  address: z.string(),
  name: z.string(),
  pool_created_at: z.string().nullish(),
  base_token_price_usd: decimal,
  reserve_in_usd: decimal,
  fdv_usd: decimal,
  market_cap_usd: decimal,
  volume_usd: last24Hours,
  price_change_percentage: last24Hours,
  transactions: z.object({ h24: tradeCounts }),
});

const relationship = z.object({ data: z.object({ id: z.string() }) });

const pool = z.object({
  attributes: poolAttributes,
  relationships: z.object({
    base_token: relationship,
    quote_token: relationship,
    dex: relationship,
  }),
});

/** Relationship IDs are `<network>_<address>`. Network IDs may contain `_`, addresses never do. */
function addressFromId(id: string): string {
  return id.slice(id.lastIndexOf('_') + 1);
}

function toTokenPool({ attributes, relationships }: z.output<typeof pool>): TokenPool {
  return {
    address: attributes.address,
    name: attributes.name,
    dexId: relationships.dex.data.id,
    baseTokenAddress: addressFromId(relationships.base_token.data.id),
    quoteTokenAddress: addressFromId(relationships.quote_token.data.id),
    createdAt: attributes.pool_created_at ?? null,
    baseTokenPriceUsd: attributes.base_token_price_usd,
    reserveUsd: attributes.reserve_in_usd,
    fdvUsd: attributes.fdv_usd,
    marketCapUsd: attributes.market_cap_usd,
    volumeUsd24h: attributes.volume_usd.h24,
    priceChangePercent24h: attributes.price_change_percentage.h24,
    transactions24h: attributes.transactions.h24,
  };
}

export const tokenPoolsSchema = z
  .object({ data: z.array(pool) })
  .transform(({ data }) => data.map((item) => toTokenPool(item)));

/** `include=base_token` adds each base token, with its coin ID, name and ticker, under `included`. */
const includedResource = z.object({
  id: z.string(),
  attributes: z.object({
    coingecko_coin_id: z.string().nullish(),
    name: z.string().nullish(),
    symbol: z.string().nullish(),
  }),
});

export const screenedPoolsSchema = z
  .object({ data: z.array(pool), included: z.array(includedResource).default([]) })
  .transform(({ data, included }): ScreenedPool[] => {
    const tokens = new Map(included.map(({ id, attributes }) => [id, attributes]));
    return data.map((item) => {
      const token = tokens.get(item.relationships.base_token.data.id);
      return {
        ...toTokenPool(item),
        baseTokenCoinId: token?.coingecko_coin_id ?? null,
        baseTokenName:
          token?.name === undefined || token.name === null
            ? null
            : safeLabel(token.name, NAME_MAX_LENGTH),
        baseTokenSymbol:
          token?.symbol === undefined || token.symbol === null
            ? null
            : safeLabel(token.symbol, SYMBOL_MAX_LENGTH),
      };
    });
  });

// Token prices (tokens/multi)

const tokenPrice = z.object({
  attributes: z.object({
    address: z.string(),
    price_usd: decimal,
    image_url: z.string().nullish(),
  }),
});

export const tokenPricesSchema = z
  .object({ data: z.array(tokenPrice) })
  .transform(({ data }): TokenPrice[] =>
    data.map(({ attributes }) => ({
      address: attributes.address,
      priceUsd: attributes.price_usd,
      imageUrl: safeImageUrl(attributes.image_url),
    })),
  );

// Coins

export const coinIdsSchema = z
  .array(z.object({ id: z.string() }))
  .transform((coins) => coins.map((coin) => coin.id));

export const listedCoinsSchema = z
  .array(
    z.object({
      id: z.string(),
      symbol: z.string(),
      name: z.string(),
      market_cap: z.number().nullish(),
    }),
  )
  .transform((coins) =>
    coins.map(({ id, symbol, name, market_cap = null }): ListedCoin => ({
      id,
      symbol,
      name,
      marketCapUsd: market_cap,
    })),
  );

// Pool OHLCV

/** `[timestamp, open, high, low, close, volume]` */
const candleTuple = z.tuple([
  z.number(),
  z.number(),
  z.number(),
  z.number(),
  z.number(),
  z.number(),
]);

const ohlcvAttributes = z.object({ ohlcv_list: z.array(candleTuple) });

function toCandle([timestamp, open, high, low, close, volume]: z.output<
  typeof candleTuple
>): Candle {
  return { timestamp, open, high, low, close, volume };
}

/** Coingecko returns candles newest first; the client returns them oldest first. */
export const ohlcvSchema = resource(ohlcvAttributes).transform(({ data }) =>
  data.attributes.ohlcv_list
    .map((tuple) => toCandle(tuple))
    .toSorted((a, b) => a.timestamp - b.timestamp),
);

// Errors

const statusError = z.object({ status: z.object({ error_message: z.string() }) });
const plainError = z.object({ error: z.string() });

/** Error bodies look like `{ status: { error_message } }` or `{ error }`. */
export const errorBodySchema = z
  .union([statusError, plainError])
  .transform((body) => ('status' in body ? body.status.error_message : body.error));
