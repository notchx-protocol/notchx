import { Hono } from 'hono';
import { z } from 'zod';

import { isAgentName } from '@notchx/programs';
import { nicknameKey } from '@notchx/store';

import { addressSchema } from '../http/parameters.ts';
import { nowSeconds, sessionWallet } from '../http/session.ts';

import type { ApiDependencies } from '../dependencies.ts';

/**
 * A handle: letters, digits and underscores, shown with an @ and next to the wallet. Names that
 * read as NotchX or as an agent, look-alikes included, are refused.
 */
const nicknameBody = z.object({
  nickname: z
    .string()
    .trim()
    .regex(/^\w{3,20}$/)
    .refine((nickname) => !nicknameKey(nickname).includes('notchx'), 'reserved_nickname')
    .refine((nickname) => !isAgentName(nickname, nicknameKey), 'reserved_nickname'),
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
      const isReserved = parsed.error.issues.some((issue) => issue.message === 'reserved_nickname');
      return c.json({ error: isReserved ? 'reserved_nickname' : 'invalid_nickname' }, 400);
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
