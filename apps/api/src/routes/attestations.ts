import { Hono } from 'hono';

import { META } from '../http/meta.ts';
import { SAS_PROGRAM } from '../presenters/attestation.ts';

import type { ApiDependencies } from '../dependencies.ts';

/** `/v1/attestations`: the SAS program, credential and schema, and every live attestation. */
export function attestationsRoutes({ store }: ApiDependencies): Hono {
  const routes = new Hono();
  routes.get('/', (c) => {
    const attestations = store.attestations();
    const [first] = attestations;
    return c.json({
      meta: META,
      program: SAS_PROGRAM,
      cluster: first?.cluster ?? null,
      credential: first?.credential ?? null,
      schema: first?.schema ?? null,
      attestations: attestations.map(({ tokenAddress, address, runId, signature }) => ({
        tokenAddress,
        address,
        runId,
        signature,
      })),
    });
  });
  return routes;
}
