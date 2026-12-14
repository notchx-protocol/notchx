import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';

import type { Store } from '@notchx/store';

import { publicCache } from './http/cache.ts';
import { actionsRoutes } from './routes/actions.ts';
import { attestationsRoutes } from './routes/attestations.ts';
import { badgesRoutes } from './routes/badges.ts';
import { checkRoutes } from './routes/check.ts';
import { gradeMixRoutes } from './routes/grade-mix.ts';
import { healthRoutes } from './routes/health.ts';
import { leagueRoutes } from './routes/league.ts';
import { methodologyRoutes } from './routes/methodology.ts';
import { ratingsRoutes } from './routes/ratings.ts';
import { receiptsRoutes } from './routes/receipts.ts';
import { runsRoutes } from './routes/runs.ts';
import { trackRecordRoutes } from './routes/track-record.ts';

import type { ApiDependencies } from './dependencies.ts';

export interface AppOptions extends Partial<Omit<ApiDependencies, 'store'>> {
  readonly store: Store;
  readonly corsOrigins: readonly string[];
}

/** The public read-only API: shared middleware, then one route module per resource. */
export function createApp({ corsOrigins, ...options }: AppOptions): Hono {
  const dependencies: ApiDependencies = {
    trackRecordFromRun: 1,
    appUrl: 'http://localhost:3000',
    publicUrl: 'http://localhost:8787',
    ...options,
  };
  const app = new Hono();

  // Routes may set their own policy headers (the badge must load on other sites).
  app.use(secureHeaders({ overwrite: false }));
  app.use('/v1/*', cors({ origin: [...corsOrigins], allowMethods: ['GET'] }));
  app.use('/v1/*', publicCache);

  app.route('/', healthRoutes(dependencies));
  app.route('/v1/methodology', methodologyRoutes());
  app.route('/v1/ratings', ratingsRoutes(dependencies));
  app.route('/v1/check', checkRoutes(dependencies));
  app.route('/v1/actions', actionsRoutes(dependencies));
  app.route('/v1/attestations', attestationsRoutes(dependencies));
  app.route('/v1/grade-mix', gradeMixRoutes(dependencies));
  app.route('/v1/badges', badgesRoutes(dependencies));
  app.route('/v1/track-record', trackRecordRoutes(dependencies));
  app.route('/v1/runs', runsRoutes(dependencies));
  app.route('/v1/league', leagueRoutes(dependencies));
  app.route('/v1/receipts', receiptsRoutes(dependencies));

  app.notFound((c) => c.json({ error: 'not_found' }, 404));
  app.onError((_error, c) => c.json({ error: 'internal_error' }, 500));

  return app;
}
