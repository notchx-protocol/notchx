import { Hono } from 'hono';

import { gradeRank } from '@notchx/grading';

import { META } from '../http/meta.ts';
import { addressSchema, minimumSchema } from '../http/parameters.ts';
import { attestationOf } from '../presenters/attestation.ts';

import type { ApiDependencies } from '../dependencies.ts';

/** `/v1/check/:address`: a pre-trade check for bots and AI agents, one verdict, failing closed. */
export function checkRoutes({ store, appUrl, publicUrl }: ApiDependencies): Hono {
  const routes = new Hono();
  routes.get('/:address', (c) => {
    const address = addressSchema.safeParse(c.req.param('address'));
    const minimum = minimumSchema.safeParse(c.req.query('min'));
    if (!address.success || !minimum.success) {
      return c.json({ error: address.success ? 'invalid_min' : 'invalid_address' }, 400);
    }
    const [latest] = store.tokenHistory(address.data, 1);
    const run = store.latestRun();
    const reasons: string[] = [];
    if (latest === undefined) {
      reasons.push('not_rated');
    } else {
      if (latest.runId !== run?.id) {
        reasons.push('not_in_latest_run');
      }
      if (gradeRank(latest.grade) > gradeRank(minimum.data)) {
        reasons.push('below_minimum');
      }
    }
    return c.json({
      meta: META,
      address: address.data,
      verdict: reasons.length === 0 ? 'pass' : 'fail',
      reasons,
      minimum: minimum.data,
      rating:
        latest === undefined
          ? null
          : {
              name: latest.name,
              symbol: latest.symbol,
              grade: latest.grade,
              score: latest.score,
              caps: latest.rating.caps.map((cap) => cap.id),
              flags: latest.rating.flags,
              runId: latest.runId,
              asOf: latest.asOf,
            },
      attestation: attestationOf(store, address.data),
      links: {
        token: `${appUrl}/token/${address.data}`,
        methodology: `${publicUrl}/v1/methodology`,
      },
    });
  });
  return routes;
}
