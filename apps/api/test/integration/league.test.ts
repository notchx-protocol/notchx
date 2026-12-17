import { createHash } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { scoreSeason } from '@notchx/programs';
import { openStore } from '@notchx/store';
import type { Store } from '@notchx/store';

import { createApp } from '../../src/app.ts';

// Before LEAGUE_RULES.from: scored from hourly prices.
const START = 1_797_000_000;
const END = START + 24 * 3600;

/** A settled season Alice won with three calls; Bob made one. */
function saveSeason(store: Store): string {
  const receipts = ['m1', 'm2', 'm3', 'm1'].map((mint, index) => ({
    address: `receipt-${index}`,
    mint,
    caller: index < 3 ? 'alice' : 'bob',
    postedAt: START + 600,
  }));
  const prices = new Map(
    ['m1', 'm2', 'm3'].map((mint) => [
      mint,
      [1, 2].map((priceUsd, hour) => ({
        observedAt: new Date((START + (hour + 1) * 3600) * 1000).toISOString(),
        priceUsd,
      })),
    ]),
  );
  const result = JSON.stringify(
    scoreSeason({
      season: { id: 1, address: 'season-1', startsAt: START, endsAt: END },
      entries: [
        { player: 'alice', joinedAt: START },
        { player: 'bob', joinedAt: START },
      ],
      receipts,
      prices,
    }),
  );
  store.saveLeagueSeason({
    id: 1,
    address: 'season-1',
    status: 'settled',
    entryFee: '50000000',
    startsAt: START,
    endsAt: END,
    feeBps: 1000,
    entrants: 2,
    pot: '0',
    winner: 'alice',
    result,
    resultSha256: createHash('sha256').update(result).digest('hex'),
    final: true,
    signature: 'settle-signature',
    scoredAt: '2027-01-16T08:00:00.000Z',
  });
  return result;
}

describe('league api', () => {
  let store: Store;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    store = openStore(':memory:');
    app = createApp({ store, corsOrigins: [] });
  });

  afterEach(() => {
    store.close();
  });

  it('lists seasons with their standings and settlement', async () => {
    saveSeason(store);
    const response = await app.request('/v1/league');
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      meta: { disclaimer: string };
      seasons: {
        status: string;
        winner: string;
        settlement: { explorerUrl: string };
        standings: { player: string; calls: number; eligible: boolean }[];
      }[];
    };
    expect(body.meta.disclaimer).toMatch(/test SOL/);
    const [season] = body.seasons;
    expect(season).toMatchObject({ status: 'settled', winner: 'alice' });
    expect(season?.settlement.explorerUrl).toBe(
      'https://solscan.io/tx/settle-signature?cluster=devnet',
    );
    expect(season?.standings).toMatchObject([
      { player: 'alice', calls: 3, eligible: true },
      { player: 'bob', calls: 1, eligible: false },
    ]);
  });

  it('serves a season with every call, and the exact text its hash covers', async () => {
    const result = saveSeason(store);
    const response = await app.request('/v1/league/1');
    const season = (await response.json()) as {
      season: { standings: { calls: { mint: string; change: number }[] }[] };
    };
    expect(season.season.standings[0]?.calls.map((call) => call.change)).toStrictEqual([
      100, 100, 100,
    ]);

    const raw = await app.request('/v1/league/1/result');
    const text = await raw.text();
    expect(text).toBe(result);
    expect(createHash('sha256').update(text).digest('hex')).toBe(
      store.leagueSeason(1)?.resultSha256,
    );
  });

  it.each(['/v1/league/2', '/v1/league/zero', '/v1/league/0/result'])(
    'answers 404 for %s',
    async (path) => {
      const response = await app.request(path);
      expect(response.status).toBe(404);
      await expect(response.json()).resolves.toStrictEqual({ error: 'season_not_found' });
    },
  );
});
