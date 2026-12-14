import { Hono } from 'hono';

import { idSchema } from '../http/parameters.ts';
import { runSummary } from '../presenters/run.ts';

import type { ApiDependencies } from '../dependencies.ts';

/** `/v1/runs`: rating runs, their Solana commitments and their exact committed payloads. */
export function runsRoutes({ store }: ApiDependencies): Hono {
  const routes = new Hono();
  const runOf = (id: string) => {
    const parsed = idSchema.safeParse(id);
    return parsed.success ? store.getRun(parsed.data) : undefined;
  };

  routes.get('/latest', (c) => {
    const run = store.latestRun();
    return run === undefined ? c.json({ error: 'no_runs' }, 404) : c.json({ run: runSummary(run) });
  });

  routes.get('/:id', (c) => {
    const run = runOf(c.req.param('id'));
    return run === undefined
      ? c.json({ error: 'run_not_found' }, 404)
      : c.json({ run: runSummary(run) });
  });

  /** The exact bytes committed on Solana: sha256(body) equals the hash in the memo. */
  routes.get('/:id/payload', (c) => {
    const run = runOf(c.req.param('id'));
    return run === undefined
      ? c.json({ error: 'run_not_found' }, 404)
      : c.body(run.payload, 200, { 'Content-Type': 'application/json; charset=utf-8' });
  });

  return routes;
}
