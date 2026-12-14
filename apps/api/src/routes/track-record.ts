import { Hono } from 'hono';

import { buildTrackRecord } from '@notchx/store';

import { META } from '../http/meta.ts';

import type { ApiDependencies } from '../dependencies.ts';

/** `/v1/track-record`: what followed each token's first committed grade. */
export function trackRecordRoutes({ store, trackRecordFromRun }: ApiDependencies): Hono {
  // ponytail: recomputed from every price observation per request (cached 60 s downstream).
  // Precompute it once per run if the observations table grows past a few hundred thousand rows.
  const routes = new Hono();
  routes.get('/', (c) =>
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
  return routes;
}
