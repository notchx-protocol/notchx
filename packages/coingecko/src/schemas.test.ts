import { describe, expect, it } from 'vitest';

import { decimal, ohlcvSchema, tokenInfoSchema, tokenPoolsSchema } from './schemas.ts';

function tokenResponse(attributes: Record<string, unknown>) {
  return {
    data: { attributes: { address: 'Mint1', name: 'Token', symbol: 'TKN', ...attributes } },
  };
}

describe('decimal', () => {
  it.each([
    ['0.000001897894326', 0.000001897894326],
    ['-2.5', -2.5],
    ['1.5e-7', 1.5e-7],
    [42, 42],
    ['', null],
    [null, null],
    [undefined, null],
  ])('parses %j', (input, expected) => {
    expect(decimal.parse(input)).toBe(expected);
  });

  it.each(['0x10', ' 1', 'Infinity', 'NaN', '1,000', 'e', '-'])('rejects %j', (input) => {
    expect(decimal.safeParse(input).success).toBe(false);
  });
});

describe('tokenInfoSchema', () => {
  it('maps authority and honeypot flags', () => {
    const info = tokenInfoSchema.parse(
      tokenResponse({ mint_authority: 'no', freeze_authority: 'Authority1', is_honeypot: 'yes' }),
    );

    expect(info).toMatchObject({
      mintAuthority: 'revoked',
      freezeAuthority: 'active',
      honeypot: 'yes',
    });
  });

  it('treats missing optional fields as unknown', () => {
    expect(tokenInfoSchema.parse(tokenResponse({}))).toStrictEqual({
      address: 'Mint1',
      name: 'Token',
      symbol: 'TKN',
      decimals: null,
      coingeckoCoinId: null,
      gtScore: null,
      gtScoreDetails: null,
      gtVerified: false,
      holderCount: null,
      top10HolderPercent: null,
      holdersUpdatedAt: null,
      mintAuthority: 'unknown',
      freezeAuthority: 'unknown',
      honeypot: 'unknown',
      developerHoldingPercent: null,
    });
  });
});

describe('tokenPoolsSchema', () => {
  it('strips network prefixes that contain underscores', () => {
    const [pool] = tokenPoolsSchema.parse({
      data: [
        {
          attributes: {
            address: 'Pool1',
            name: 'A / B',
            volume_usd: { h24: '10' },
            price_change_percentage: { h24: '-1.5' },
            transactions: { h24: { buys: 1, sells: 2, buyers: 1, sellers: 2 } },
          },
          relationships: {
            base_token: { data: { id: 'polygon_pos_0xbase' } },
            quote_token: { data: { id: 'polygon_pos_0xquote' } },
            dex: { data: { id: 'uniswap_v3' } },
          },
        },
      ],
    });

    expect(pool).toMatchObject({
      baseTokenAddress: '0xbase',
      quoteTokenAddress: '0xquote',
      dexId: 'uniswap_v3',
    });
  });
});

describe('ohlcvSchema', () => {
  it('returns candles oldest first', () => {
    const candles = ohlcvSchema.parse({
      data: {
        attributes: {
          ohlcv_list: [
            [200, 1, 1, 1, 1, 1],
            [100, 2, 2, 2, 2, 2],
          ],
        },
      },
    });

    expect(candles.map((candle) => candle.timestamp)).toStrictEqual([100, 200]);
  });
});
