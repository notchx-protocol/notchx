import type { CoingeckoClient, TokenPool } from '@notchx/coingecko';
import { qualifiedPools, rateToken } from '@notchx/grading';
import type { RatingEntry } from '@notchx/store';

export const NETWORK = 'solana';
const PRICE_HISTORY_DAYS = 30;

/**
 * The deepest pool that trades the token as its base against SOL, USDC or USDT, so prices and
 * candles are the token's and come from a market its issuer can't price alone.
 */
function mainPool(address: string, pools: readonly TokenPool[]): TokenPool | undefined {
  return qualifiedPools(address, pools)
    .filter((pool) => pool.baseTokenAddress === address)
    .toSorted((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0))[0];
}

/** Fetches one token's data from Coingecko and rates it. */
export async function gradeToken(
  client: CoingeckoClient,
  address: string,
  asOf: Date,
): Promise<RatingEntry> {
  const [token, pools] = await Promise.all([
    client.getTokenInfo(NETWORK, address),
    client.getTokenPools(NETWORK, address),
  ]);
  const main = mainPool(address, pools);
  const candles =
    main === undefined
      ? []
      : await client.getPoolOhlcv(NETWORK, main.address, {
          timeframe: 'day',
          limit: PRICE_HISTORY_DAYS,
        });

  return {
    token: { address, name: token.name, symbol: token.symbol },
    metadata: {
      imageUrl: token.imageUrl,
      largeImageUrl: token.largeImageUrl,
      websites: token.websites,
      twitterHandle: token.twitterHandle,
      telegramHandle: token.telegramHandle,
      discordUrl: token.discordUrl,
      farcasterUrl: token.farcasterUrl,
      description: token.description,
      categories: token.categories,
      coingeckoCoinId: token.coingeckoCoinId,
      gtVerified: token.gtVerified,
    },
    rating: rateToken({ token, pools, candles, asOf }),
    market: {
      priceUsd: main?.baseTokenPriceUsd ?? null,
      fdvUsd: main?.fdvUsd ?? null,
      marketCapUsd: main?.marketCapUsd ?? null,
      reserveUsd: main?.reserveUsd ?? null,
      volumeUsd24h: main?.volumeUsd24h ?? null,
      priceChangePercent24h: main?.priceChangePercent24h ?? null,
      mainPoolAddress: main?.address ?? null,
      dexId: main?.dexId ?? null,
    },
  };
}
