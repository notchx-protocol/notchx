import { describe, expect, it, vi } from 'vitest';

import { createCoingeckoClient } from './client.ts';
import { CoingeckoError } from './errors.ts';

const API_KEY = 'unit-test-key';
const BASE_URL = 'https://coingecko.test/api/v3';

function clientWith(fetchMock: typeof fetch) {
  return createCoingeckoClient({ apiKey: API_KEY, baseUrl: BASE_URL, fetch: fetchMock });
}

function coins(count: number, prefix: string) {
  return Array.from({ length: count }, (_, index) => ({ id: `${prefix}${index}` }));
}

describe('createCoingeckoClient', () => {
  it('sends the key in a header and the options as query parameters', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ data: { attributes: { ohlcv_list: [] } } }));

    await clientWith(fetchMock).getPoolOhlcv('solana', 'Pool1', {
      timeframe: 'hour',
      aggregate: 4,
      limit: 2,
    });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toHaveProperty(
      'href',
      `${BASE_URL}/onchain/networks/solana/pools/Pool1/ohlcv/hour?aggregate=4&limit=2&currency=usd`,
    );
    expect(new Headers(init?.headers).get('x-cg-pro-api-key')).toBe(API_KEY);
  });

  it('screens pools with the megafilter', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: [] }));

    await clientWith(fetchMock).screenPools({
      network: 'solana',
      reserveUsdMin: 25_000,
      poolAgeHoursMin: 720,
      sort: 'h24_volume_usd_desc',
      page: 2,
    });

    expect(fetchMock.mock.calls[0]?.[0]).toHaveProperty(
      'href',
      `${BASE_URL}/onchain/pools/megafilter?networks=solana&reserve_in_usd_min=25000&pool_created_hour_min=720&sort=h24_volume_usd_desc&page=2&include=base_token`,
    );
  });

  it('pages through a category until a short page', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(coins(250, 'a')))
      .mockResolvedValueOnce(Response.json(coins(1, 'b')));

    const ids = await clientWith(fetchMock).getCategoryCoinIds('stablecoins');

    expect(ids).toHaveLength(251);
    expect(ids.at(-1)).toBe('b0');
    expect(fetchMock.mock.calls[1]?.[0]).toHaveProperty(
      'href',
      `${BASE_URL}/coins/markets?vs_currency=usd&category=stablecoins&per_page=250&page=2`,
    );
  });

  it('reads the largest coins from one page', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json([
        { id: 'big', symbol: 'big', name: 'Big Chain', market_cap: 9e11 },
        { id: 'unknown', symbol: 'unk', name: 'Unknown', market_cap: null },
      ]),
    );

    await expect(clientWith(fetchMock).getLargestCoins()).resolves.toStrictEqual([
      { id: 'big', symbol: 'big', name: 'Big Chain', marketCapUsd: 9e11 },
      { id: 'unknown', symbol: 'unk', name: 'Unknown', marketCapUsd: null },
    ]);
    expect(fetchMock.mock.calls[0]?.[0]).toHaveProperty(
      'href',
      `${BASE_URL}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250`,
    );
  });

  it('fetches token prices 50 addresses at a time', async () => {
    const addresses = Array.from({ length: 51 }, (_, index) => `Mint${String(index)}`);
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ data: [{ attributes: { address: 'Mint0', price_usd: '0.5' } }] }),
      )
      .mockResolvedValueOnce(
        Response.json({ data: [{ attributes: { address: 'Mint50', price_usd: null } }] }),
      );

    const prices = await clientWith(fetchMock).getTokenPrices('solana', addresses);

    expect(prices).toStrictEqual([
      { address: 'Mint0', priceUsd: 0.5, imageUrl: null },
      { address: 'Mint50', priceUsd: null, imageUrl: null },
    ]);
    expect(fetchMock.mock.calls[0]?.[0]).toHaveProperty(
      'href',
      `${BASE_URL}/onchain/networks/solana/tokens/multi/${addresses.slice(0, 50).join(',')}`,
    );
    expect(fetchMock.mock.calls[1]?.[0]).toHaveProperty(
      'href',
      `${BASE_URL}/onchain/networks/solana/tokens/multi/Mint50`,
    );
  });

  it('sends no request for an empty list of token prices', async () => {
    const fetchMock = vi.fn<typeof fetch>();

    await expect(clientWith(fetchMock).getTokenPrices('solana', [])).resolves.toStrictEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps 429 to a rate_limited error with Retry-After', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json(
          { status: { error_code: 429, error_message: 'Rate limit exceeded' } },
          { status: 429, headers: { 'retry-after': '30' } },
        ),
      );

    await expect(clientWith(fetchMock).getTokenInfo('solana', 'Mint1')).rejects.toMatchObject({
      kind: 'rate_limited',
      status: 429,
      retryAfterSeconds: 30,
    });
  });

  it('reports API errors with the API message and without the key', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ status: { error_code: 404, error_message: 'Not found' } }, { status: 404 }),
      );

    const result = clientWith(fetchMock).getTokenInfo('solana', 'Mint1');

    await expect(result).rejects.toBeInstanceOf(CoingeckoError);
    await expect(result).rejects.toMatchObject({
      kind: 'http',
      status: 404,
      path: '/onchain/networks/solana/tokens/Mint1/info',
      message: 'Coingecko responded 404: Not found',
    });
  });

  it('rejects payloads that break the contract', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: [] }));

    await expect(clientWith(fetchMock).getTokenInfo('solana', 'Mint1')).rejects.toMatchObject({
      kind: 'invalid_response',
    });
  });

  it.each([
    ['timeout', new DOMException('The operation timed out.', 'TimeoutError')],
    ['network', new TypeError('fetch failed')],
  ])('reports %s failures', async (kind, failure) => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(failure);

    await expect(clientWith(fetchMock).getTokenInfo('solana', 'Mint1')).rejects.toMatchObject({
      kind,
      cause: failure,
    });
  });

  it('rejects unsafe path segments before sending a request', async () => {
    const fetchMock = vi.fn<typeof fetch>();

    await expect(clientWith(fetchMock).getTokenInfo('solana', '../keys')).rejects.toBeInstanceOf(
      RangeError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
