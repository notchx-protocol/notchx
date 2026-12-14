import { describe, expect, it, vi } from 'vitest';

import { Trace } from '../run/trace.ts';

import { createNotchxApi } from './api.ts';

const BASE = 'https://api.test';

describe('createNotchxApi', () => {
  it('retries rate limits and server errors, and cites the response it used', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('busy', { status: 429 }))
      .mockResolvedValueOnce(new Response('down', { status: 503 }))
      .mockResolvedValueOnce(Response.json({ seasons: [{ id: 2, address: 'season2' }] }));
    const trace = new Trace();

    const seasons = await createNotchxApi(BASE, trace, fetcher, [0, 0]).seasons();

    expect(seasons).toStrictEqual({ data: [{ id: 2, address: 'season2' }], cite: 's1' });
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(trace.sources).toMatchObject([{ id: 's1', kind: 'api', ref: `${BASE}/v1/league` }]);
  });

  it('gives up after the last retry, and never retries a client error', async () => {
    const busy = vi.fn<typeof fetch>(() => Promise.resolve(new Response('', { status: 429 })));
    const missing = vi.fn<typeof fetch>(() => Promise.resolve(new Response('', { status: 404 })));

    await expect(createNotchxApi(BASE, new Trace(), busy, [0]).ratings()).rejects.toThrow('429');
    expect(busy).toHaveBeenCalledTimes(2);
    await expect(
      createNotchxApi(BASE, new Trace(), missing, [0]).check('Mint', 'BBB'),
    ).rejects.toThrow('404');
    expect(missing).toHaveBeenCalledTimes(1);
  });

  it('rejects a response that does not match the contract', async () => {
    const fetcher = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ verdict: 'maybe' })));

    await expect(createNotchxApi(BASE, new Trace(), fetcher).check('Mint', 'A')).rejects.toThrow();
  });
});
