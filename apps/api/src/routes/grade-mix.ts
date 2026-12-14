import { Hono } from 'hono';

import { runsSchema } from '../http/parameters.ts';

import type { ApiDependencies } from '../dependencies.ts';

/** `/v1/grade-mix`: how many tokens held each grade, run by run. */
export function gradeMixRoutes({ store, trackRecordFromRun }: ApiDependencies): Hono {
  const routes = new Hono();
  routes.get('/', (c) => {
    const runs = runsSchema.safeParse(c.req.query('runs'));
    return runs.success
      ? c.json({ runs: store.gradeMix(runs.data, trackRecordFromRun) })
      : c.json({ error: 'invalid_runs' }, 400);
  });
  return routes;
}
