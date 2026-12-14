import { Hono } from 'hono';

import type { ApiDependencies } from '../dependencies.ts';

/** `/healthz`: liveness, with the time of the latest run so a stalled indexer shows. */
export function healthRoutes({ store }: ApiDependencies): Hono {
  const routes = new Hono();
  routes.get('/healthz', (c) =>
    c.json({ status: 'ok', latestRunAt: store.latestRun()?.asOf ?? null }),
  );
  return routes;
}
