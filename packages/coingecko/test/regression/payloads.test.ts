import { describe, expect, it } from 'vitest';

import { ohlcvSchema, tokenInfoSchema, tokenPoolsSchema } from '../../src/schemas.ts';
import poolOhlcv from '../fixtures/pool-ohlcv.json' with { type: 'json' };
import tokenInfo from '../fixtures/token-info.json' with { type: 'json' };
import tokenPools from '../fixtures/token-pools.json' with { type: 'json' };

/**
 * Recorded Coingecko responses (trimmed to the fields we read) must keep mapping to the same
 * values. A failure here means either the mapping changed or Coingecko changed its contract.
 */
describe('recorded coingecko payloads', () => {
  it('maps token info', () => {
    expect(tokenInfoSchema.parse(tokenInfo)).toMatchInlineSnapshot(`
      {
        "address": "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
        "categories": [
          "Bonk Flippers",
          "Charms Character",
        ],
        "coingeckoCoinId": "bonk",
        "decimals": 5,
        "description": "Bonk is a dog-themed memecoin on the Solana blockchain.",
        "developerHoldingPercent": 0,
        "discordUrl": "https://discord.gg/ubqvDDFUhf",
        "farcasterUrl": null,
        "freezeAuthority": "revoked",
        "gtScore": 59.32028571428572,
        "gtScoreDetails": {
          "creation": 100,
          "holders": 75,
          "info": 100,
          "pool": 62.857,
          "transaction": 64,
        },
        "gtVerified": true,
        "holderCount": 1015303,
        "holdersUpdatedAt": "2026-12-12T16:50:18Z",
        "honeypot": "unknown",
        "imageUrl": "https://coin-images.coingecko.com/coins/images/28600/small/bonk.jpg?1696527587",
        "largeImageUrl": "https://coin-images.coingecko.com/coins/images/28600/large/bonk.jpg?1696527587",
        "mintAuthority": "revoked",
        "name": "Bonk",
        "symbol": "Bonk",
        "telegramHandle": null,
        "top10HolderPercent": 40.3815,
        "twitterHandle": "bonk_inu",
        "websites": [
          "https://www.bonkcoin.com/",
        ],
      }
    `);
  });

  it('maps token pools', () => {
    expect(tokenPoolsSchema.parse(tokenPools)).toMatchInlineSnapshot(`
      [
        {
          "address": "5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9",
          "baseTokenAddress": "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
          "baseTokenPriceUsd": 0.000001897894326,
          "createdAt": "2026-05-01T00:00:04Z",
          "dexId": "orca",
          "fdvUsd": 167003794.751951,
          "marketCapUsd": 167003794.751951,
          "name": "Bonk / SOL",
          "priceChangePercent24h": 2.79,
          "quoteTokenAddress": "So11111111111111111111111111111111111111112",
          "reserveUsd": 182455.9244,
          "transactions24h": {
            "buyers": 863,
            "buys": 2578,
            "sellers": 1276,
            "sells": 3588,
          },
          "volumeUsd24h": 75124.9791117549,
        },
        {
          "address": "31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777",
          "baseTokenAddress": "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
          "baseTokenPriceUsd": 0.000001904913336,
          "createdAt": "2026-05-01T01:08:20Z",
          "dexId": "meteora",
          "fdvUsd": 167621427.29837,
          "marketCapUsd": 167621427.29837,
          "name": "Bonk / USDC",
          "priceChangePercent24h": 3.24,
          "quoteTokenAddress": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
          "reserveUsd": 148439.3042,
          "transactions24h": {
            "buyers": 164,
            "buys": 350,
            "sellers": 205,
            "sells": 410,
          },
          "volumeUsd24h": 64307.5573479749,
        },
      ]
    `);
  });

  it('maps pool candles oldest first', () => {
    expect(ohlcvSchema.parse(poolOhlcv)).toMatchInlineSnapshot(`
      [
        {
          "close": 0.0000018939228946107635,
          "high": 0.0000018984727769486426,
          "low": 0.0000018790795520811416,
          "open": 0.0000018803016340203134,
          "timestamp": 1797084000,
          "volume": 4463.504164499327,
        },
        {
          "close": 0.0000018952671654669617,
          "high": 0.0000019013111754041979,
          "low": 0.0000018893309222878567,
          "open": 0.0000018939228946107635,
          "timestamp": 1797087600,
          "volume": 2244.9876512669052,
        },
        {
          "close": 0.0000018978943257846559,
          "high": 0.0000019004176460228406,
          "low": 0.0000018900698348840955,
          "open": 0.0000018952671654669617,
          "timestamp": 1797091200,
          "volume": 1646.9665482517821,
        },
      ]
    `);
  });
});
