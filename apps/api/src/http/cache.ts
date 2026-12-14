import type { MiddlewareHandler } from 'hono';

/**
 * Lets clients and proxies keep a successful response for a minute: data changes hourly. A route
 * that set its own policy (a signed-in wallet's data) keeps it.
 */
export const publicCache: MiddlewareHandler = async (c, next) => {
  await next();
  if (c.res.status === 200 && !c.res.headers.has('Cache-Control')) {
    c.header('Cache-Control', 'public, max-age=60');
  }
};
