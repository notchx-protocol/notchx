import { Hono } from 'hono';

import { addressSchema } from '../http/parameters.ts';
import { untilChanged } from '../http/until-changed.ts';
import { gradeBadge } from '../renderers/badge.ts';

import type { ApiDependencies } from '../dependencies.ts';

/** `/v1/badges/{address}` or `{address}.svg`: an embeddable SVG of a token's current grade. */
export function badgesRoutes({ store }: ApiDependencies): Hono {
  const grades = untilChanged(
    store,
    () => new Map(store.latestRatings().map((rating) => [rating.address, rating.grade])),
  );
  const routes = new Hono();
  routes.get('/:file', (c) => {
    const address = addressSchema.safeParse(c.req.param('file').replace(/\.svg$/, ''));
    if (!address.success) {
      return c.json({ error: 'invalid_address' }, 400);
    }
    return c.body(gradeBadge(grades().get(address.data) ?? null), 200, {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'",
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
  });
  return routes;
}
