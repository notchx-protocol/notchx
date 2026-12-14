import { Hono } from 'hono';

import { META } from '../http/meta.ts';
import { LIMIT_MAX, limitSchema } from '../http/parameters.ts';
import { untilChanged } from '../http/until-changed.ts';
import { actionsFeed } from '../renderers/feed.ts';

import type { ApiDependencies } from '../dependencies.ts';

/** `/v1/actions`: initial ratings, upgrades and downgrades, as JSON and as an Atom feed. */
export function actionsRoutes({ store, appUrl, publicUrl }: ApiDependencies): Hono {
  // Newest first, so any smaller limit is a prefix of the largest one.
  const recent = untilChanged(store, () => store.ratingActions(LIMIT_MAX));
  const routes = new Hono();

  routes.get('/', (c) => {
    const limit = limitSchema.safeParse(c.req.query('limit'));
    return limit.success
      ? c.json({ meta: META, actions: recent().slice(0, limit.data) })
      : c.json({ error: 'invalid_limit' }, 400);
  });

  routes.get('/feed', (c) =>
    c.body(
      actionsFeed({
        actions: recent().slice(0, 100),
        appUrl,
        selfUrl: new URL('/v1/actions/feed', publicUrl).href,
      }),
      200,
      { 'Content-Type': 'application/atom+xml; charset=utf-8' },
    ),
  );

  return routes;
}
