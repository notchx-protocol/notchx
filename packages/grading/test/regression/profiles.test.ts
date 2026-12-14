import { describe, expect, it } from 'vitest';

import { rateToken } from '../../src/index.ts';
import { AS_OF, dailyCandles, pool, token } from '../builders.ts';

/**
 * Synthetic token profiles with pinned ratings. A change here is a methodology change:
 * bump METHODOLOGY_VERSION and say why in the pull request.
 */
describe('methodology regression', () => {
  it('rates an established memecoin', () => {
    const rating = rateToken({
      token: token({ holderCount: 950_000, top10HolderPercent: 41, developerHoldingPercent: 0 }),
      pools: [
        pool({ reserveUsd: 180_000, volumeUsd24h: 75_000, createdAt: '2026-05-01T00:00:00Z' }),
        pool({
          reserveUsd: 150_000,
          volumeUsd24h: 64_000,
          createdAt: '2026-05-01T01:00:00Z',
          transactions24h: { buys: 350, sells: 410, buyers: 164, sellers: 205 },
        }),
      ],
      candles: dailyCandles([1, 1.04, 0.98, 1.1, 1.06, 0.95, 0.97, 1.02, 1.08, 1.01, 0.99, 1.03]),
      asOf: AS_OF,
    });

    expect(rating).toMatchInlineSnapshot(`
      {
        "caps": [],
        "factors": [
          {
            "flags": [],
            "id": "liquidity",
            "metrics": {
              "otherPools": 0,
              "poolCount": 2,
              "reserveUsd": 330000,
            },
            "score": 50.6,
            "weight": 0.25,
          },
          {
            "flags": [],
            "id": "activity",
            "metrics": {
              "traders24h": 50369,
              "turnover": 0.42,
              "volumeUsd24h": 139000,
            },
            "score": 100,
            "weight": 0.15,
          },
          {
            "flags": [],
            "id": "stability",
            "metrics": {
              "dailyVolatility": 0.0635,
              "days": 12,
              "maxDrawdown": 0.1364,
            },
            "score": 88.3,
            "weight": 0.2,
          },
          {
            "flags": [],
            "id": "holders",
            "metrics": {
              "holderCount": 950000,
              "top10HolderPercent": 41,
            },
            "score": 72.9,
            "weight": 0.2,
          },
          {
            "flags": [],
            "id": "controls",
            "metrics": {
              "developerHoldingPercent": 0,
              "freezeAuthority": "revoked",
              "honeypot": "no",
              "mintAuthority": "revoked",
            },
            "score": 100,
            "weight": 0.15,
          },
          {
            "flags": [],
            "id": "age",
            "metrics": {
              "ageDays": 225,
            },
            "score": 91.8,
            "weight": 0.05,
          },
        ],
        "flags": [],
        "grade": "A",
        "methodology": "notchx-v2",
        "score": 79.5,
        "scoreGrade": "A",
      }
    `);
  });

  it('rates a fresh launch with an active mint authority', () => {
    const rating = rateToken({
      token: token({
        holderCount: 820,
        top10HolderPercent: 78,
        mintAuthority: 'active',
        freezeAuthority: 'revoked',
        developerHoldingPercent: 14,
      }),
      pools: [
        pool({
          reserveUsd: 42_000,
          volumeUsd24h: 610_000,
          createdAt: '2026-12-09T12:00:00Z',
          transactions24h: { buys: 2100, sells: 1900, buyers: 700, sellers: 640 },
        }),
      ],
      candles: dailyCandles([0.002, 0.0051, 0.0033]),
      asOf: AS_OF,
    });

    expect(rating).toMatchInlineSnapshot(`
      {
        "caps": [
          {
            "id": "mint_authority_active",
            "maxGrade": "B",
          },
          {
            "id": "short_price_history",
            "maxGrade": "BB",
          },
        ],
        "factors": [
          {
            "flags": [],
            "id": "liquidity",
            "metrics": {
              "otherPools": 0,
              "poolCount": 1,
              "reserveUsd": 42000,
            },
            "score": 20.8,
            "weight": 0.25,
          },
          {
            "flags": [
              "high_churn",
            ],
            "id": "activity",
            "metrics": {
              "traders24h": 1340,
              "turnover": 14.52,
              "volumeUsd24h": 610000,
            },
            "score": 23.8,
            "weight": 0.15,
          },
          {
            "flags": [
              "short_price_history",
            ],
            "id": "stability",
            "metrics": {
              "dailyVolatility": null,
              "days": 3,
              "maxDrawdown": null,
            },
            "score": 0,
            "weight": 0.2,
          },
          {
            "flags": [],
            "id": "holders",
            "metrics": {
              "holderCount": 820,
              "top10HolderPercent": 78,
            },
            "score": 19.6,
            "weight": 0.2,
          },
          {
            "flags": [],
            "id": "controls",
            "metrics": {
              "developerHoldingPercent": 14,
              "freezeAuthority": "revoked",
              "honeypot": "no",
              "mintAuthority": "active",
            },
            "score": 25,
            "weight": 0.15,
          },
          {
            "flags": [],
            "id": "age",
            "metrics": {
              "ageDays": 2.5,
            },
            "score": 15.5,
            "weight": 0.05,
          },
        ],
        "flags": [
          "high_churn",
          "short_price_history",
        ],
        "grade": "C",
        "methodology": "notchx-v2",
        "score": 17.2,
        "scoreGrade": "C",
      }
    `);
  });
});
