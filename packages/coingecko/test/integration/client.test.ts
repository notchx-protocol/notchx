import { once } from 'node:events';
import { createServer } from 'node:http';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createCoingeckoClient } from '../../src/index.ts';
import errorNotFound from '../fixtures/error-not-found.json' with { type: 'json' };
import poolOhlcv from '../fixtures/pool-ohlcv.json' with { type: 'json' };
import tokenInfo from '../fixtures/token-info.json' with { type: 'json' };
import tokenPools from '../fixtures/token-pools.json' with { type: 'json' };

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** A local stand-in for the Coingecko API: real HTTP, real fetch, recorded payloads. */
const API_KEY = 'integration-test-key';
const TOKEN = tokenInfo.data.attributes.address;
const POOL = tokenPools.data[0]?.attributes.address ?? '';
const SILENT_TOKEN = 'NeverAnswers';

const routes = new Map<string, unknown>([
  [`/api/v3/onchain/networks/solana/tokens/${TOKEN}/info`, tokenInfo],
  [`/api/v3/onchain/networks/solana/tokens/${TOKEN}/pools`, tokenPools],
  [`/api/v3/onchain/networks/solana/pools/${POOL}/ohlcv/hour`, poolOhlcv],
]);

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}

function handle(request: IncomingMessage, response: ServerResponse): void {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  if (pathname.includes(SILENT_TOKEN)) {
    return;
  }
  if (request.headers['x-cg-pro-api-key'] !== API_KEY) {
    send(response, 401, { error: 'Invalid API key' });
    return;
  }
  const body = routes.get(pathname);
  if (body === undefined) {
    send(response, 404, errorNotFound);
    return;
  }
  send(response, 200, body);
}

describe('coingecko client over HTTP', () => {
  const server = createServer(handle);
  let baseUrl = '';

  beforeAll(async () => {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}/api/v3`;
  });

  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  it('reads token info, pools and candles', async () => {
    const client = createCoingeckoClient({ apiKey: API_KEY, baseUrl });

    const [info, pools, candles] = await Promise.all([
      client.getTokenInfo('solana', TOKEN),
      client.getTokenPools('solana', TOKEN),
      client.getPoolOhlcv('solana', POOL, { timeframe: 'hour', limit: 3 }),
    ]);

    expect(info.address).toBe(TOKEN);
    expect(pools.map((pool) => pool.baseTokenAddress)).toStrictEqual([TOKEN, TOKEN]);
    expect(candles).toHaveLength(3);
  });

  it('surfaces authentication and lookup errors', async () => {
    const unauthorized = createCoingeckoClient({ apiKey: 'wrong-key', baseUrl });
    const client = createCoingeckoClient({ apiKey: API_KEY, baseUrl });

    await expect(unauthorized.getTokenInfo('solana', TOKEN)).rejects.toMatchObject({
      kind: 'http',
      status: 401,
      message: 'Coingecko responded 401: Invalid API key',
    });
    await expect(client.getTokenInfo('solana', 'UnknownMint')).rejects.toMatchObject({
      kind: 'http',
      status: 404,
      message: 'Coingecko responded 404: Not found',
    });
  });

  it('times out when the server does not answer', async () => {
    const client = createCoingeckoClient({ apiKey: API_KEY, baseUrl, timeoutMs: 50 });

    await expect(client.getTokenInfo('solana', SILENT_TOKEN)).rejects.toMatchObject({
      kind: 'timeout',
    });
  });
});
