import { Hono } from 'hono';
import { z } from 'zod';

import { decodeAccounts, decodeReceipt, RECEIPT_PROGRAM } from '@notchx/programs';

import { LEAGUE_META } from '../http/meta.ts';
import { addressSchema, limitSchema } from '../http/parameters.ts';
import { untilChanged } from '../http/until-changed.ts';
import { syncedAt } from '../presenters/chain.ts';

import type { ApiDependencies } from '../dependencies.ts';

const querySchema = z.object({
  mint: addressSchema.optional(),
  caller: addressSchema.optional(),
  limit: limitSchema,
  /** The `next` of the page before: the last receipt it listed. */
  before: addressSchema.optional(),
});

/**
 * Every receipt on Solana, newest first, a page at a time, from the accounts apps/chain indexes.
 * Receipts are never edited or closed and new ones sort first, so a page after a cursor stays put.
 */
export function receiptsRoutes({ store }: ApiDependencies): Hono {
  const routes = new Hono();
  const newestFirst = untilChanged(store, () =>
    decodeAccounts(store.chainAccounts('receipt'), decodeReceipt).toSorted(
      (left, right) => right.postedAt - left.postedAt || left.address.localeCompare(right.address),
    ),
  );

  routes.get('/', (c) => {
    const query = querySchema.safeParse(c.req.query());
    if (!query.success) {
      const field = query.error.issues[0]?.path[0];
      return c.json({ error: field === 'limit' ? 'invalid_limit' : 'invalid_address' }, 400);
    }
    const { mint, caller, limit, before } = query.data;
    const receipts = newestFirst().filter(
      (receipt) =>
        (mint === undefined || receipt.mint === mint) &&
        (caller === undefined || receipt.caller === caller),
    );
    const start =
      before === undefined ? 0 : receipts.findIndex((receipt) => receipt.address === before) + 1;
    if (before !== undefined && start === 0) {
      return c.json({ error: 'invalid_cursor' }, 400);
    }
    const page = receipts.slice(start, start + limit);
    return c.json({
      meta: LEAGUE_META,
      program: RECEIPT_PROGRAM,
      syncedAt: syncedAt(store),
      receipts: page,
      next: start + limit < receipts.length ? (page.at(-1)?.address ?? null) : null,
    });
  });

  return routes;
}
