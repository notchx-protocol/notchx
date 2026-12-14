import { Hono } from 'hono';

import { addressSchema } from '../http/parameters.ts';
import { gradeBadge } from '../renderers/badge.ts';

import type { ApiDependencies } from '../dependencies.ts';

/** `/v1/badges/{address}` or `{address}.svg`: an embeddable SVG of a token's current grade. */
export function badgesRoutes({ store }: ApiDependencies): Hono {
  const routes = new Hono();
  routes.get('/:file', (c) => {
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
  return routes;
}
