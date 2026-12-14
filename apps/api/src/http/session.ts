import { createHash } from 'node:crypto';

import { getCookie } from 'hono/cookie';

import type { Store } from '@notchx/store';

import type { Context, MiddlewareHandler } from 'hono';

/** `__Host-`: the browser keeps it only if it is Secure, on this host, for every path. */
export const SESSION_COOKIE = '__Host-session';
/** How long a sign-in lasts. */
export const SESSION_SECONDS = 7 * 24 * 3600;

export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

export const nowSeconds = (): number => Math.floor(Date.now() / 1000);

/** The wallet signed in on this request, from its session cookie. */
export function sessionWallet(c: Context, store: Store): string | undefined {
  const token = getCookie(c, SESSION_COOKIE);
  // A real token is 43 characters; anything far longer is not worth hashing.
  return token === undefined || token.length > 64
    ? undefined
    : store.sessionAddress(sha256(token), nowSeconds());
}

/** Responses about the signed-in wallet are never stored by browsers or proxies. */
export const noStore: MiddlewareHandler = async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
};

/**
 * Refuses a request that changes state unless it comes from one of the app's origins. Browsers
 * always send Origin on these, so a page on another site cannot act with the session cookie.
 */
export function fromOrigins(origins: readonly string[]): MiddlewareHandler {
  return async (c, next) => {
    const isSafe = c.req.method === 'GET' || c.req.method === 'HEAD';
    return isSafe || origins.includes(c.req.header('origin') ?? '')
      ? next()
      : c.json({ error: 'origin_not_allowed' }, 403);
  };
}
