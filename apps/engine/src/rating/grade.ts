import type { CoingeckoClient } from '@notchx/coingecko';
import { mainPool, rateToken } from '@notchx/grading';
import type { RatingEntry } from '@notchx/store';

export const NETWORK = 'solana';
const PRICE_HISTORY_DAYS = 30;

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
