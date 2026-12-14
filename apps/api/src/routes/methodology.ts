import { Hono } from 'hono';

import { methodology } from '../content/methodology.ts';

/** `/v1/methodology`: factors, weights, caps and the scale, from the grading code. */
export function methodologyRoutes(): Hono {
  const routes = new Hono();
  routes.get('/', (c) => c.json({ methodology }));
  return routes;
}
