import { createHash } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { rateToken } from '@notchx/grading';
import { AS_OF, flatCandles, pool, token } from '@notchx/grading/testing';
import { openStore } from '@notchx/store';
import type { NewRun, RatingEntry, Store } from '@notchx/store';

import { createApp } from '../../src/app.ts';

const MINT = 'Tok1'.padEnd(32, '1');
const ORIGIN = 'https://notchx.site';

/** A healthy token rates AAA; one with no pool is capped at D. */
function entry(hasMarket: boolean): RatingEntry {
  return {
    token: { address: MINT, name: 'Token One', symbol: 'ONE' },
    rating: rateToken({
      token: token({ address: MINT }),
      pools: hasMarket ? [pool({ baseTokenAddress: MINT })] : [],
      candles: flatCandles(30),
      asOf: AS_OF,
    }),
    market: {
      priceUsd: 1,
      fdvUsd: null,
      marketCapUsd: null,
      reserveUsd: null,
      volumeUsd24h: null,
      priceChangePercent24h: null,
      mainPoolAddress: null,
      dexId: null,
    },
  };
}

function newRun(payload = '{}'): NewRun {
  return {
    startedAt: AS_OF.toISOString(),
    asOf: AS_OF.toISOString(),
    methodology: 'notchx-v1',
    payload,
    payloadSha256: createHash('sha256').update(payload).digest('hex'),
    entries: [],
  };
}

function saveRun(store: Store, hasMarket: boolean): { id: number; payload: string } {
  const payload = JSON.stringify({ hasMarket });
  const id = store.saveRun({ ...newRun(payload), entries: [entry(hasMarket)] });
  return { id, payload };
}

describe('api', () => {
  let store: Store;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    store = openStore(':memory:');
    app = createApp({ store, corsOrigins: [ORIGIN] });
  });

  afterEach(() => {
    store.close();
  });

  async function getJson(path: string) {
    const response = await app.request(path);
    return { response, body: (await response.json()) as Record<string, unknown> };
  }

  it('logs a failed request on stderr and answers only internal_error', async () => {
    const broken = openStore(':memory:');
    const brokenApp = createApp({ store: broken, corsOrigins: [] });
    broken.close();
    const lines: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      lines.push(String(chunk));
      return true;
    });
    const response = await brokenApp.request('/v1/ratings');
    vi.restoreAllMocks();

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toStrictEqual({ error: 'internal_error' });
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({
      level: 'error',
      message: 'Request failed',
      method: 'GET',
      path: '/v1/ratings',
    });
  });

  it('answers with empty results before the first run', async () => {
    await expect(getJson('/healthz')).resolves.toMatchObject({
      body: { status: 'ok', latestRunAt: null },
    });
    await expect(getJson('/v1/ratings')).resolves.toMatchObject({
      body: { run: null, ratings: [] },
    });
    await expect(getJson('/v1/runs/latest')).resolves.toMatchObject({
      response: { status: 404 },
      body: { error: 'no_runs' },
    });
  });

  it('serves ratings, history and actions with attribution', async () => {
    saveRun(store, true);
    const { id } = saveRun(store, false);
    store.recordCommitment(id, {
      signature: 'sig',
      cluster: 'devnet',
      committedAt: AS_OF.toISOString(),
    });

    const ratings = await getJson('/v1/ratings');
    expect(ratings.response.headers.get('cache-control')).toBe('public, max-age=60');
    expect(ratings.body).toMatchObject({
      meta: { source: expect.stringContaining('GeckoTerminal') as unknown },
      run: { id, commitment: { explorerUrl: 'https://solscan.io/tx/sig?cluster=devnet' } },
      ratings: [{ address: MINT, grade: 'D', previousGrade: 'AAA' }],
    });

    const hour = Math.floor(Date.now() / 3_600_000) * 3600;
    const candle = { open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 };
    store.recordCandles(MINT, '1h', 'Pool', [
      { timestamp: hour - 22 * 86_400, ...candle },
      { timestamp: hour - 3600, ...candle },
    ]);
    const detail = await getJson(`/v1/ratings/${MINT}`);
    expect(detail.body).toMatchObject({
      rating: { grade: 'D' },
      history: [{ grade: 'D' }, { grade: 'AAA' }],
      candles: [{ startAt: hour - 3600, open: 1, high: 2, low: 0.5, close: 1.5, volumeUsd: 10 }],
    });
    expect((detail.body as { candles: unknown[] }).candles).toHaveLength(1);

    const actions = await getJson('/v1/actions?limit=1');
    expect(actions.body).toMatchObject({ actions: [{ kind: 'downgrade', grade: 'D' }] });
  });

  it('gives agents a fail-closed pre-trade verdict', async () => {
    const unrated = await getJson(`/v1/check/${MINT}`);
    expect(unrated.body).toMatchObject({
      verdict: 'fail',
      reasons: ['not_rated'],
      minimum: 'BBB',
      rating: null,
    });

    saveRun(store, true);
    const healthy = await getJson(`/v1/check/${MINT}?min=A`);
    expect(healthy.response.headers.get('cache-control')).toBe('public, max-age=60');
    expect(healthy.body).toMatchObject({
      verdict: 'pass',
      reasons: [],
      minimum: 'A',
      rating: { symbol: 'ONE', grade: 'AAA', caps: [] },
      links: { token: `http://localhost:3000/token/${MINT}` },
    });

    saveRun(store, false);
    const capped = await getJson(`/v1/check/${MINT}`);
    expect(capped.body).toMatchObject({
      verdict: 'fail',
      reasons: ['below_minimum'],
      rating: { grade: 'D', caps: expect.arrayContaining(['no_market']) as unknown },
    });
    await expect(getJson(`/v1/check/${MINT}?min=D`)).resolves.toMatchObject({
      body: { verdict: 'pass' },
    });

    // A grade from an older run no longer describes the token.
    const other = 'Oth1'.padEnd(32, '1');
    store.saveRun({
      ...newRun(),
      entries: [{ ...entry(true), token: { address: other, name: 'Other', symbol: 'OTH' } }],
    });
    await expect(getJson(`/v1/check/${MINT}?min=D`)).resolves.toMatchObject({
      body: { verdict: 'fail', reasons: ['not_in_latest_run'] },
    });
  });

  it('serves the exact payload committed on chain', async () => {
    const { id, payload } = saveRun(store, true);

    const response = await app.request(`/v1/runs/${id}/payload`);
    const text = await response.text();

    expect(text).toBe(payload);
    expect(createHash('sha256').update(text).digest('hex')).toBe(store.getRun(id)?.payloadSha256);
  });

  it.each([
    ['/v1/ratings/not-an-address', 400, 'invalid_address'],
    ['/v1/check/not-an-address', 400, 'invalid_address'],
    [`/v1/check/${MINT}?min=AAAA`, 400, 'invalid_min'],
    [`/v1/ratings/${'Z'.repeat(32)}`, 404, 'not_rated'],
    ['/v1/actions?limit=0', 400, 'invalid_limit'],
    ['/v1/runs/abc', 404, 'run_not_found'],
    ['/v1/runs/99/payload', 404, 'run_not_found'],
    ['/nope', 404, 'not_found'],
  ])('GET %s → %i %s', async (path, status, error) => {
    await expect(getJson(path)).resolves.toMatchObject({ response: { status }, body: { error } });
  });

  it('serves the track record from committed grades and observed prices', async () => {
    saveRun(store, true);

    const { response, body } = await getJson('/v1/track-record');

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      meta: { source: expect.stringContaining('Coingecko') as unknown },
      trackRecord: {
        horizonHours: 24,
        transitions: [{ from: 'AAA', to: 'AAA', count: 1 }],
        tokens: [{ symbol: 'ONE', initial: { grade: 'AAA', priceUsd: 1 }, horizon: null }],
      },
    });
  });

  it('serves an embeddable grade badge that other sites may load', async () => {
    saveRun(store, true);

    const rated = await app.request(`/v1/badges/${MINT}.svg`);
    const unknown = await app.request(`/v1/badges/${'Unrated'.padEnd(32, '1')}`);

    expect(rated.headers.get('content-type')).toBe('image/svg+xml; charset=utf-8');
    expect(rated.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(rated.headers.get('content-security-policy')).toBe("default-src 'none'");
    await expect(rated.text()).resolves.toContain('NotchX grade: AAA');
    await expect(unknown.text()).resolves.toContain('NotchX grade: not rated');
    await expect(getJson('/v1/badges/not-an-address')).resolves.toMatchObject({
      response: { status: 400 },
      body: { error: 'invalid_address' },
    });
    const ratings = await app.request('/v1/ratings');
    expect(ratings.headers.get('cross-origin-resource-policy')).toBe('same-origin');
  });

  it('reuses reads until the next write, then serves the new run', async () => {
    saveRun(store, true);
    const latestRatings = vi.spyOn(store, 'latestRatings');

    await getJson('/v1/ratings');
    await expect(getJson('/v1/ratings')).resolves.toMatchObject({ body: { run: { id: 1 } } });
    expect(latestRatings).toHaveBeenCalledTimes(1);

    saveRun(store, false);

    await expect(getJson('/v1/ratings')).resolves.toMatchObject({
      body: { run: { id: 2 }, ratings: [{ grade: 'D' }] },
    });
    const badge = await app.request(`/v1/badges/${MINT}.svg`);
    await expect(badge.text()).resolves.toContain('NotchX grade: D');
    await expect(getJson('/v1/actions?limit=1')).resolves.toMatchObject({
      body: { actions: [{ grade: 'D' }] },
    });
  });

  it('marks the last rating of a token that left the universe as not current', async () => {
    const other = 'Tok2'.padEnd(32, '2');
    saveRun(store, true);

    await expect(getJson(`/v1/ratings/${MINT}`)).resolves.toMatchObject({
      body: { current: true, rating: { grade: 'AAA' } },
    });

    store.saveRun({
      ...newRun('{"run":2}'),
      entries: [{ ...entry(true), token: { address: other, name: 'Token Two', symbol: 'TWO' } }],
    });

    await expect(getJson(`/v1/ratings/${MINT}`)).resolves.toMatchObject({
      body: { current: false, rating: { grade: 'AAA', runId: 1 } },
    });
    await expect(getJson(`/v1/ratings/${other}`)).resolves.toMatchObject({
      body: { current: true },
    });
  });

  it('serves token prices for charts and the grade mix of recent runs', async () => {
    saveRun(store, true);
    saveRun(store, false);

    await expect(getJson(`/v1/ratings/${MINT}`)).resolves.toMatchObject({
      body: {
        prices: [
          { runId: 1, priceUsd: 1 },
          { runId: 2, priceUsd: 1 },
        ],
      },
    });
    await expect(getJson('/v1/grade-mix?runs=1')).resolves.toMatchObject({
      body: { runs: [{ runId: 2, counts: { D: 1 } }] },
    });
    await expect(getJson('/v1/grade-mix?runs=0')).resolves.toMatchObject({
      response: { status: 400 },
      body: { error: 'invalid_runs' },
    });
  });

  it('links each token to its attestation on Solana', async () => {
    saveRun(store, true);

    await expect(getJson(`/v1/ratings/${MINT}`)).resolves.toMatchObject({
      body: { attestation: null },
    });

    store.replaceAttestations(1, {
      cluster: 'devnet',
      credential: 'cred',
      schema: 'schema',
      attested: [{ tokenAddress: MINT, address: 'att', signature: 'sig' }],
    });

    await expect(getJson(`/v1/ratings/${MINT}`)).resolves.toMatchObject({
      body: { attestation: { address: 'att', runId: 1, credential: 'cred', schema: 'schema' } },
    });
    await expect(getJson('/v1/attestations')).resolves.toMatchObject({
      body: {
        cluster: 'devnet',
        credential: 'cred',
        schema: 'schema',
        attestations: [{ tokenAddress: MINT, address: 'att', runId: 1, signature: 'sig' }],
      },
    });
  });

  it('publishes rating actions as an Atom feed', async () => {
    saveRun(store, true);

    const response = await app.request('/v1/actions/feed');
    const feed = await response.text();

    expect(response.headers.get('content-type')).toBe('application/atom+xml; charset=utf-8');
    expect(feed).toContain('<link rel="self" href="http://localhost:8787/v1/actions/feed"/>');
    expect(feed).toContain('<title>ONE rated AAA</title>');
  });

  it('allows only configured origins and sets security headers', async () => {
    const allowed = await app.request('/v1/ratings', { headers: { Origin: ORIGIN } });
    const denied = await app.request('/v1/ratings', { headers: { Origin: 'https://evil.test' } });

    expect(allowed.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(denied.headers.get('access-control-allow-origin')).toBeNull();
    expect(allowed.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('publishes the methodology from the grading constants', async () => {
    const { body } = await getJson('/v1/methodology');
    const { factors, scale } = body.methodology as {
      factors: { weight: number }[];
      scale: { grade: string }[];
    };

    expect(factors.reduce((total, factor) => total + factor.weight, 0)).toBeCloseTo(1);
    expect(scale.map((step) => step.grade)).toStrictEqual([
      'AAA',
      'AA',
      'A',
      'BBB',
      'BB',
      'B',
      'CCC',
      'CC',
      'C',
      'D',
    ]);
  });
});
