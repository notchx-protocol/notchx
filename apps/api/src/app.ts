import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';

import type { Store } from '@notchx/store';

import { publicCache } from './http/cache.ts';
import { fromOrigins, noStore } from './http/session.ts';
import { actionsRoutes } from './routes/actions.ts';
import { attestationsRoutes } from './routes/attestations.ts';
import { authRoutes } from './routes/auth.ts';
import { badgesRoutes } from './routes/badges.ts';
import { checkRoutes } from './routes/check.ts';
import { gradeMixRoutes } from './routes/grade-mix.ts';
import { healthRoutes } from './routes/health.ts';
import { leagueRoutes } from './routes/league.ts';
import { methodologyRoutes } from './routes/methodology.ts';
import { profilesRoutes } from './routes/profiles.ts';
import { ratingsRoutes } from './routes/ratings.ts';
import { receiptsRoutes } from './routes/receipts.ts';
import { runsRoutes } from './routes/runs.ts';
import { trackRecordRoutes } from './routes/track-record.ts';

import type { ApiDependencies } from './dependencies.ts';
import type { MiddlewareHandler } from 'hono';

export interface AppOptions extends Partial<Omit<ApiDependencies, 'store'>> {
  readonly store: Store;
  readonly corsOrigins: readonly string[];
}

/** The public API, and wallet sign-in for nicknames: shared middleware, then one module per resource. */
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
  // Only the app sends the session cookie, for sign-in and nicknames. Every other allowed origin,
  // such as the landing page, reads public data without credentials.
  const appOrigin = new URL(dependencies.appUrl).origin;
  const withSession = cors({
    origin: corsOrigins.includes(appOrigin) ? appOrigin : [],
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true,
  });
  const readOnly = cors({ origin: [...corsOrigins], allowMethods: ['GET'] });
  const corsFor: MiddlewareHandler = (c, next) =>
    c.req.header('origin') === appOrigin ? withSession(c, next) : readOnly(c, next);
  app.use('/v1/*', corsFor);
  app.use('/v1/*', publicCache);
  // Only the app may change state with the session; the landing page reads like any site.
  for (const path of ['/v1/auth/*', '/v1/profiles/*']) {
    app.use(path, fromOrigins([appOrigin]));
    app.use(
      path,
      bodyLimit({ maxSize: 4096, onError: (c) => c.json({ error: 'body_too_large' }, 413) }),
    );
  }
  // About the signed-in wallet: never kept. Nicknames are public and cached like the rest.
  app.use('/v1/auth/*', noStore);
  app.use('/v1/profiles/me', noStore);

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
  app.route('/v1/auth', authRoutes(dependencies));
  app.route('/v1/profiles', profilesRoutes(dependencies));

  app.notFound((c) => c.json({ error: 'not_found' }, 404));
  app.onError((error, c) => {
    // One JSON line on stderr, like the engine's logs: the route and the error, never the body.
    process.stderr.write(
      `${JSON.stringify({ time: new Date().toISOString(), level: 'error', message: 'Request failed', method: c.req.method, path: c.req.path, error: error.message })}\n`,
    );
    return c.json({ error: 'internal_error' }, 500);
  });

  return app;
}
