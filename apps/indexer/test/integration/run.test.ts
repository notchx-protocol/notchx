import { createHash } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CoingeckoError } from '@notchx/coingecko';
import type { CoingeckoClient } from '@notchx/coingecko';
import { AS_OF } from '@notchx/grading/testing';
import { openStore } from '@notchx/store';
import type { Store } from '@notchx/store';

import { runIndexer } from '../../src/run.ts';
import { fakeClient, poolsFor } from '../fakes.ts';

describe('runIndexer', () => {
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

  function run(commit?: (memo: string) => Promise<string>) {
    return runIndexer({
      client,
      store,
      commit,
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
});
