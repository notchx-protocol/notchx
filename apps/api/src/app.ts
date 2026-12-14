import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { z } from 'zod';

import { GRADES, gradeRank, METHODOLOGY_VERSION } from '@notchx/grading';
import { buildTrackRecord } from '@notchx/store';
import type { RunRecord, Store } from '@notchx/store';

import { gradeBadge } from './badge.ts';
import { actionsFeed } from './feed.ts';
import { leagueRoutes } from './league.ts';
import { methodology } from './methodology.ts';

/** Base58 Solana address. */
const addressSchema = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
const limitSchema = z.coerce.number().int().min(1).max(200).default(50);
const runIdSchema = z.coerce.number().int().min(1);
/** The worst grade a check still passes; investment grade by default. */
const minimumSchema = z.enum(GRADES).default('BBB');
/** The Solana Attestation Service program, the same on devnet and mainnet. */
const SAS_PROGRAM = '22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG';

function attestationOf(store: Store, tokenAddress: string) {
  const found = store
    .attestations()
    .find((attestation) => attestation.tokenAddress === tokenAddress);
  if (found === undefined) {
    return null;
  }
  const { address, runId, signature, cluster, credential, schema } = found;
  return {
    address,
    runId,
    signature,
    cluster,
    credential,
    schema,
    program: SAS_PROGRAM,
    explorerUrl: explorerUrl(`address/${address}`, cluster),
  };
}
/** Hourly runs: 168 is a week, 720 a month. */
const runsSchema = z.coerce.number().int().min(1).max(720).default(168);
/** Enough rating history for a token page chart: three weeks of hourly runs. */
const HISTORY_LIMIT = 500;

/** Attribution and disclaimer, sent with every data response. */
export const META = {
  source:
    'Onchain market data from GeckoTerminal via the Coingecko API (https://www.coingecko.com/en/api)',
  disclaimer: `Grades, scores and rating actions are computed by NotchX (methodology ${METHODOLOGY_VERSION}). They are not Coingecko data and not investment advice.`,
} as const;

/** A Solana Explorer link; `path` is `tx/<signature>` or `address/<address>`. */
function explorerUrl(path: string, cluster: string): string {
  const suffix = cluster === 'mainnet-beta' ? '' : `?cluster=${cluster}`;
  return `https://explorer.solana.com/${path}${suffix}`;
}

function runSummary(run: RunRecord) {
  return {
    id: run.id,
    asOf: run.asOf,
    methodology: run.methodology,
    tokenCount: run.tokenCount,
    payloadSha256: run.payloadSha256,
    payloadPath: `/v1/runs/${run.id}/payload`,
    commitment:
      run.commitment === null
        ? null
        : {
            ...run.commitment,
            explorerUrl: explorerUrl(`tx/${run.commitment.signature}`, run.commitment.cluster),
          },
  };
}

export interface AppOptions {
  readonly store: Store;
  readonly corsOrigins: readonly string[];
  /** The first run the track record counts. Defaults to 1. */
  readonly trackRecordFromRun?: number;
  /** Public origins of the web app and of this API, for links in the feed. */
  readonly appUrl?: string;
  readonly publicUrl?: string;
}

export function createApp({
  store,
  corsOrigins,
  trackRecordFromRun = 1,
  appUrl = 'http://localhost:3000',
  publicUrl = 'http://localhost:8787',
}: AppOptions): Hono {
  const app = new Hono();

  // Routes may set their own policy headers (the badge must load on other sites).
  app.use(secureHeaders({ overwrite: false }));
  app.use('/v1/*', cors({ origin: [...corsOrigins], allowMethods: ['GET'] }));
  app.use('/v1/*', async (c, next) => {
    await next();
    if (c.res.status === 200) {
      c.header('Cache-Control', 'public, max-age=60');
    }
  });

  app.get('/healthz', (c) =>
    c.json({ status: 'ok', latestRunAt: store.latestRun()?.asOf ?? null }),
  );

  app.get('/v1/methodology', (c) => c.json({ methodology }));

  app.get('/v1/ratings', (c) => {
    const run = store.latestRun();
    return c.json({
      meta: META,
      run: run === undefined ? null : runSummary(run),
      ratings: store.latestRatings(),
    });
  });

  app.get('/v1/ratings/:address', (c) => {
    const address = addressSchema.safeParse(c.req.param('address'));
    if (!address.success) {
      return c.json({ error: 'invalid_address' }, 400);
    }
    const history = store.tokenHistory(address.data, HISTORY_LIMIT);
    const [latest] = history;
    const oldest = history.at(-1);
    if (latest === undefined || oldest === undefined) {
      return c.json({ error: 'not_rated' }, 404);
    }
    const run = store.getRun(latest.runId);
    return c.json({
      meta: META,
      rating: latest,
      run: run === undefined ? null : runSummary(run),
      history: history.map(({ runId, asOf, grade, score }) => ({ runId, asOf, grade, score })),
      attestation: attestationOf(store, address.data),
      // Prices keep coming after a token leaves the universe; the chart shows both.
      prices: store
        .tokenPrices(address.data, oldest.runId)
        .map(({ runId, observedAt, priceUsd }) => ({ runId, observedAt, priceUsd })),
    });
  });

  // A pre-trade check for bots and AI agents: one call, one verdict, failing closed.
  app.get('/v1/check/:address', (c) => {
    const address = addressSchema.safeParse(c.req.param('address'));
    const minimum = minimumSchema.safeParse(c.req.query('min'));
    if (!address.success || !minimum.success) {
      return c.json({ error: address.success ? 'invalid_min' : 'invalid_address' }, 400);
    }
    const [latest] = store.tokenHistory(address.data, 1);
    const run = store.latestRun();
    const reasons: string[] = [];
    if (latest === undefined) {
      reasons.push('not_rated');
    } else {
      if (latest.runId !== run?.id) {
        reasons.push('not_in_latest_run');
      }
      if (gradeRank(latest.grade) > gradeRank(minimum.data)) {
        reasons.push('below_minimum');
      }
    }
    return c.json({
      meta: META,
      address: address.data,
      verdict: reasons.length === 0 ? 'pass' : 'fail',
      reasons,
      minimum: minimum.data,
      rating:
        latest === undefined
          ? null
          : {
              name: latest.name,
              symbol: latest.symbol,
              grade: latest.grade,
              score: latest.score,
              caps: latest.rating.caps.map((cap) => cap.id),
              flags: latest.rating.flags,
              runId: latest.runId,
              asOf: latest.asOf,
            },
      attestation: attestationOf(store, address.data),
      links: {
        token: `${appUrl}/token/${address.data}`,
        methodology: `${publicUrl}/v1/methodology`,
      },
    });
  });

  app.get('/v1/actions', (c) => {
    const limit = limitSchema.safeParse(c.req.query('limit'));
    return limit.success
      ? c.json({ meta: META, actions: store.ratingActions(limit.data) })
      : c.json({ error: 'invalid_limit' }, 400);
  });

  app.get('/v1/attestations', (c) => {
    const attestations = store.attestations();
    const [first] = attestations;
    return c.json({
      meta: META,
      program: SAS_PROGRAM,
      cluster: first?.cluster ?? null,
      credential: first?.credential ?? null,
      schema: first?.schema ?? null,
      attestations: attestations.map(({ tokenAddress, address, runId, signature }) => ({
        tokenAddress,
        address,
        runId,
        signature,
      })),
    });
  });

  app.get('/v1/grade-mix', (c) => {
    const runs = runsSchema.safeParse(c.req.query('runs'));
    return runs.success
      ? c.json({ runs: store.gradeMix(runs.data, trackRecordFromRun) })
      : c.json({ error: 'invalid_runs' }, 400);
  });

  app.get('/v1/actions/feed', (c) =>
    c.body(
      actionsFeed({
        actions: store.ratingActions(100),
        appUrl,
        selfUrl: new URL('/v1/actions/feed', publicUrl).href,
      }),
      200,
      { 'Content-Type': 'application/atom+xml; charset=utf-8' },
    ),
  );

  /** An embeddable SVG of a token's current grade: `/v1/badges/{address}` or `{address}.svg`. */
  app.get('/v1/badges/:file', (c) => {
    const address = addressSchema.safeParse(c.req.param('file').replace(/\.svg$/, ''));
    if (!address.success) {
      return c.json({ error: 'invalid_address' }, 400);
    }
    const grade = store.latestRatings().find((rating) => rating.address === address.data)?.grade;
    return c.body(gradeBadge(grade ?? null), 200, {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'",
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
  });

  // ponytail: recomputed from every price observation per request (cached 60 s downstream).
  // Precompute it once per run if the observations table grows past a few hundred thousand rows.
  app.get('/v1/track-record', (c) =>
    c.json({
      meta: META,
      trackRecord: buildTrackRecord({
        fromRunId: trackRecordFromRun,
        initial: store.initialRatings(trackRecordFromRun),
        current: store.latestRatings(),
        observations: store.priceObservations(),
      }),
    }),
  );

  app.get('/v1/runs/latest', (c) => {
    const run = store.latestRun();
    return run === undefined ? c.json({ error: 'no_runs' }, 404) : c.json({ run: runSummary(run) });
  });

  app.get('/v1/runs/:id', (c) => {
    const id = runIdSchema.safeParse(c.req.param('id'));
    const run = id.success ? store.getRun(id.data) : undefined;
    return run === undefined
      ? c.json({ error: 'run_not_found' }, 404)
      : c.json({ run: runSummary(run) });
  });

  /** The exact bytes committed on Solana: sha256(body) equals the hash in the memo. */
  app.get('/v1/runs/:id/payload', (c) => {
    const id = runIdSchema.safeParse(c.req.param('id'));
    const run = id.success ? store.getRun(id.data) : undefined;
    return run === undefined
      ? c.json({ error: 'run_not_found' }, 404)
      : c.body(run.payload, 200, { 'Content-Type': 'application/json; charset=utf-8' });
  });

  app.route('/v1/league', leagueRoutes(store));

  app.notFound((c) => c.json({ error: 'not_found' }, 404));
  app.onError((_error, c) => c.json({ error: 'internal_error' }, 500));

  return app;
}
