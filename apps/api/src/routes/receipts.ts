import { Hono } from 'hono';
import { z } from 'zod';

import { decodeAccounts, decodeReceipt, RECEIPT_PROGRAM } from '@notchx/programs';

import { LEAGUE_META } from '../http/meta.ts';
import { addressSchema } from '../http/parameters.ts';
import { untilChanged } from '../http/until-changed.ts';
import { syncedAt } from '../presenters/chain.ts';

import type { ApiDependencies } from '../dependencies.ts';

const querySchema = z.object({ mint: addressSchema.optional(), caller: addressSchema.optional() });

/** Every receipt on Solana, newest first, from the accounts apps/chain indexes. */
export function receiptsRoutes({ store }: ApiDependencies): Hono {
  const routes = new Hono();
  const newestFirst = untilChanged(store, () =>
    decodeAccounts(store.chainAccounts('receipt'), decodeReceipt).toSorted(
      (left, right) => right.postedAt - left.postedAt,
    ),
  );

  routes.get('/', (c) => {
    const query = querySchema.safeParse(c.req.query());
    if (!query.success) {
      return c.json({ error: 'invalid_address' }, 400);
    }
    const { mint, caller } = query.data;
    const receipts = newestFirst().filter(
      (receipt) =>
        (mint === undefined || receipt.mint === mint) &&
        (caller === undefined || receipt.caller === caller),
    );
    return c.json({
      meta: LEAGUE_META,
      program: RECEIPT_PROGRAM,
      syncedAt: syncedAt(store),
      receipts,
    });
  });

  return routes;
}
