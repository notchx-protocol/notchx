import { Hono } from 'hono';
import { z } from 'zod';

import { addressSchema } from '../http/parameters.ts';
import { nowSeconds, sessionWallet } from '../http/session.ts';

import type { ApiDependencies } from '../dependencies.ts';

/**
 * A handle: letters, digits and underscores, so it cannot pass for an agent's two-word name.
 * Names that claim to be NotchX are kept for NotchX.
 */
const nicknameBody = z.object({
  nickname: z
    .string()
    .trim()
    .regex(/^\w{3,20}$/)
    .refine((nickname) => !nickname.toLowerCase().includes('notchx')),
});

/** People's nicknames: anyone reads them, a signed-in wallet sets its own. */
export function profilesRoutes({ store }: ApiDependencies): Hono {
  const routes = new Hono();

  routes.put('/me', async (c) => {
    const address = sessionWallet(c, store);
    if (address === undefined) {
      return c.json({ error: 'not_signed_in' }, 401);
    }
    let parsed;
    try {
      parsed = nicknameBody.safeParse(await c.req.json());
    } catch {
      return c.json({ error: 'invalid_nickname' }, 400);
    }
    if (!parsed.success) {
      return c.json({ error: 'invalid_nickname' }, 400);
    }
    const { nickname } = parsed.data;
    return store.setNickname(address, nickname, nowSeconds())
      ? c.json({ address, nickname })
      : c.json({ error: 'nickname_taken' }, 409);
  });

  routes.get('/:address', (c) => {
    const address = addressSchema.safeParse(c.req.param('address'));
    return address.success
      ? c.json({ address: address.data, nickname: store.nickname(address.data) ?? null })
      : c.json({ error: 'invalid_address' }, 400);
  });

  return routes;
}
