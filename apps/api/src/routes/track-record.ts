import { Hono } from 'hono';

import { buildTrackRecord } from '@notchx/store';

import { META } from '../http/meta.ts';
import { untilChanged } from '../http/until-changed.ts';

import type { ApiDependencies } from '../dependencies.ts';

/** `/v1/track-record`: what followed each token's first committed grade. */
export function trackRecordRoutes({ store, trackRecordFromRun }: ApiDependencies): Hono {
  // Built from every price observation, so once per database change rather than per request.
  const trackRecord = untilChanged(store, () =>
    buildTrackRecord({
      fromRunId: trackRecordFromRun,
      initial: store.initialRatings(trackRecordFromRun),
      current: store.latestRatings(),
      observations: store.priceObservations(),
    }),
  );
  const routes = new Hono();
  routes.get('/', (c) => c.json({ meta: META, trackRecord: trackRecord() }));
  return routes;
}
