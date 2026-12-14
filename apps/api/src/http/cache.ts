import type { MiddlewareHandler } from 'hono';

/** Lets clients and proxies keep a successful response for a minute: data changes hourly. */
export const publicCache: MiddlewareHandler = async (c, next) => {
  await next();
  if (c.res.status === 200) {
    c.header('Cache-Control', 'public, max-age=60');
  }
};
