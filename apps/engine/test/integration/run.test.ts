import { createHash } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CoingeckoError } from '@notchx/coingecko';
import type { CoingeckoClient } from '@notchx/coingecko';
import { AS_OF } from '@notchx/grading/testing';
import { openStore } from '@notchx/store';
import type { Store } from '@notchx/store';

import { runRating } from '../../src/rating/run.ts';
import { fakeClient, poolsFor } from '../fakes.ts';

import type { Attester } from '../../src/solana/attest.ts';

describe('runRating', () => {
  let store: Store;
  let client: CoingeckoClient;

  beforeEach(() => {
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    store = openStore(':memory:');
    client = fakeClient({
      screenPools: vi.fn<CoingeckoClient['screenPools']>(() =>
        Promise.resolve(poolsFor(['GoodMint', 'MissingMint'])),
      ),
      getTokenInfo: vi.fn<CoingeckoClient['getTokenInfo']>((network, address) => {
        return address === 'MissingMint'
          ? Promise.reject(
              new CoingeckoError({ kind: 'http', status: 404, message: 'Not found', path: '/x' }),
            )
          : fakeClient().getTokenInfo(network, address);
      }),
    });
  });

  afterEach(() => {
    store.close();
  });

  function run(commit?: (memo: string) => Promise<string>, attest?: Attester) {
    return runRating({
      client,
      store,
      commit,
      attest,
      cluster: 'devnet',
      tokenLimit: 10,
      now: () => AS_OF,
    });
  }

  it('rates what it can, saves the run and commits its hash on Solana', async () => {
    const commit = vi.fn((_memo: string) => Promise.resolve('signature-1'));

    const summary = await run(commit);

    expect(summary).toMatchObject({ rated: 1, skipped: 1, signature: 'signature-1' });
    expect(commit).toHaveBeenCalledWith(
      `notchx-run-v1 run=${summary.runId} sha256=${summary.sha256}`,
    );

    const saved = store.getRun(summary.runId);
    expect(
      createHash('sha256')
        .update(saved?.payload ?? '')
        .digest('hex'),
    ).toBe(summary.sha256);
    expect(saved?.commitment).toMatchObject({ signature: 'signature-1', cluster: 'devnet' });
    expect(store.latestRatings().map((rating) => rating.address)).toStrictEqual(['GoodMint']);
  });

  it('keeps the run when the commitment fails', async () => {
    const summary = await run(() => Promise.reject(new Error('RPC unavailable')));

    expect(summary.signature).toBeNull();
    expect(store.getRun(summary.runId)?.commitment).toBeNull();
  });

  it('publishes the grades as attestations and keeps the run when that fails', async () => {
    const attest = vi.fn<Attester>((_run, claims) =>
      Promise.resolve({
        credential: 'cred',
        schema: 'schema',
        attested: claims.map((claim) => ({
          tokenAddress: claim.address,
          address: `att-${claim.address}`,
          signature: 'sig-a',
        })),
        closed: 0,
        failed: 0,
      }),
    );

    const summary = await run(undefined, attest);

    expect(summary.attested).toBe(1);
    expect(attest).toHaveBeenCalledWith(
      expect.objectContaining({ runId: summary.runId, sha256: summary.sha256 }),
      [expect.objectContaining({ address: 'GoodMint' })],
    );
    expect(store.attestations()).toMatchObject([
      { tokenAddress: 'GoodMint', address: 'att-GoodMint', cluster: 'devnet' },
    ]);

    const failed = await run(undefined, () => Promise.reject(new Error('RPC unavailable')));

    expect(failed.attested).toBeNull();
    expect(store.attestations()).toHaveLength(1);
  });

  it('saves nothing when no token can be rated', async () => {
    client = fakeClient({
      screenPools: vi.fn<CoingeckoClient['screenPools']>(() =>
        Promise.resolve(poolsFor(['MissingMint'])),
      ),
      getTokenInfo: vi.fn<CoingeckoClient['getTokenInfo']>(() => Promise.reject(new Error('down'))),
    });

    await expect(run()).rejects.toThrow('None of the 1 discovered tokens could be rated.');
    expect(store.latestRun()).toBeUndefined();
  });

  it('records closed candles: hourly for rated tokens, 5-minute ones too for open calls', async () => {
    const at = Math.floor(AS_OF.getTime() / 1000);
    const original = client;
    client = {
      ...client,
      getPoolOhlcv: vi.fn<CoingeckoClient['getPoolOhlcv']>((network, pool, query) => {
        if (query.timeframe === 'day') {
          return original.getPoolOhlcv(network, pool, query);
        }
        const step = query.timeframe === 'hour' ? 3600 : 300;
        const candle = { open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 };
        // The second candle is still open.
        return Promise.resolve([
          { timestamp: at - 2 * step, ...candle },
          { timestamp: at - step / 2, ...candle },
        ]);
      }),
    };

    const summary = await runRating({
      client,
      store,
      commit: undefined,
      attest: undefined,
      cluster: 'devnet',
      tokenLimit: 10,
      now: () => AS_OF,
      called: () => ['CalledMint'],
    });

    expect(summary.candles).toBe(3);
    expect(store.candles('GoodMint', '1h').map(({ startAt }) => startAt)).toStrictEqual([
      at - 7200,
    ]);
    expect(store.candles('GoodMint', '5m')).toStrictEqual([]);
    expect(
      store.candles('CalledMint', '5m').map(({ startAt, pool }) => [startAt, pool]),
    ).toStrictEqual([[at - 600, 'CalledMint-pool']]);
  });

  it('keeps pricing tokens that left the universe', async () => {
    await run();
    const getTokenPrices = vi.fn<CoingeckoClient['getTokenPrices']>(() =>
      Promise.resolve([
        { address: 'GoodMint', priceUsd: 2, imageUrl: 'https://coin-images.coingecko.com/g.png' },
      ]),
    );
    client = {
      ...client,
      screenPools: () => Promise.resolve(poolsFor(['OtherMint'])),
      getTokenPrices,
    };

    const summary = await run();

    expect(summary).toMatchObject({ rated: 1, observed: 1 });
    expect(getTokenPrices).toHaveBeenCalledWith('solana', ['GoodMint']);
    expect(
      store
        .priceObservations()
        .filter((observation) => observation.runId === summary.runId)
        .map(({ address, priceUsd }) => [address, priceUsd]),
    ).toStrictEqual([
      ['GoodMint', 2],
      ['OtherMint', 1],
    ]);
  });

  it('still saves the run when pricing other tokens fails', async () => {
    await run();
    client = {
      ...client,
      screenPools: () => Promise.resolve(poolsFor(['OtherMint'])),
      getTokenPrices: () => Promise.reject(new Error('down')),
    };

    const summary = await run();

    expect(summary).toMatchObject({ rated: 1, observed: 0 });
    expect(store.latestRatings().map((rating) => rating.address)).toStrictEqual(['OtherMint']);
  });

  it('loses only the failed batch when pricing other tokens', async () => {
    const ratedAddresses = Array.from({ length: 60 }, (_, index) => `Mint${String(index)}`);
    const recordPrices = vi.fn<Store['recordPrices']>();
    store = { ...store, ratedAddresses: () => ratedAddresses, recordPrices };
    client = {
      ...client,
      screenPools: () => Promise.resolve(poolsFor(['OtherMint'])),
      getTokenPrices: (_network, addresses) =>
        addresses.includes('Mint0')
          ? Promise.reject(new Error('rate limited'))
          : Promise.resolve(addresses.map((address) => ({ address, priceUsd: 1, imageUrl: null }))),
    };

    const summary = await run();

    expect(summary).toMatchObject({ rated: 1, observed: 10 });
    expect(recordPrices.mock.calls.flatMap((call) => call[2])).toHaveLength(10);
  });
});
