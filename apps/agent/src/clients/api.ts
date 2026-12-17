import { setTimeout as sleep } from 'node:timers/promises';

import { z } from 'zod';

import { GRADES } from '@notchx/grading';
import type { Grade } from '@notchx/grading';

import type { Cited, Trace } from '../run/trace.ts';

const seasonSchema = z.object({ id: z.number(), address: z.string() });
const seasonsSchema = z.object({ seasons: z.array(seasonSchema) });

const metricSchema = z.union([z.number(), z.string(), z.null()]);
const factorSchema = z.object({ id: z.string(), metrics: z.record(z.string(), metricSchema) });

const ratedSchema = z
  .object({
    address: z.string(),
    symbol: z.string(),
    grade: z.enum(GRADES),
    score: z.number(),
    runId: z.number(),
    market: z.object({
      priceUsd: z.number().nullable(),
      priceChangePercent24h: z.number().nullable(),
      fdvUsd: z.number().nullable(),
      reserveUsd: z.number().nullable(),
      volumeUsd24h: z.number().nullable(),
    }),
    rating: z.object({ factors: z.array(factorSchema) }),
  })
  .transform(({ rating, ...token }) => {
    const metrics = new Map(rating.factors.map((factor) => [factor.id, factor.metrics]));
    const number = (id: string, key: string) => {
      const value = metrics.get(id)?.[key];
      return typeof value === 'number' ? value : null;
    };
    const authority = (key: string) => {
      const value = metrics.get('controls')?.[key];
      return typeof value === 'string' ? value : null;
    };
    // The rating's own figures the agent screens and sizes its exits by.
    const risk = {
      mintAuthority: authority('mintAuthority'),
      freezeAuthority: authority('freezeAuthority'),
      top10HolderPercent: number('holders', 'top10HolderPercent'),
      poolAgeDays: number('age', 'ageDays'),
      turnover: number('activity', 'turnover'),
      dailyVolatility: number('stability', 'dailyVolatility'),
    };
    return { ...token, risk };
  });
export type RatedToken = z.output<typeof ratedSchema>;

const ratingsSchema = z.object({
  run: z.object({ id: z.number(), asOf: z.iso.datetime() }).nullable(),
  ratings: z.array(ratedSchema),
});

const checkSchema = z.object({
  verdict: z.enum(['pass', 'fail']),
  reasons: z.array(z.string()),
  attestation: z.object({ address: z.string() }).nullable(),
});
export type Check = z.output<typeof checkSchema>;

export interface NotchxApi {
  /** The latest season first. */
  seasons(): Promise<Cited<z.output<typeof seasonsSchema>['seasons']>>;
  ratings(): Promise<Cited<z.output<typeof ratingsSchema>>>;
  check(address: string, minimum: Grade): Promise<Cited<Check>>;
}

/** Rate limits and server errors are worth another try; anything else is not. */
const RETRY_DELAYS_MS = [1000, 3000, 10_000];
const REQUEST_TIMEOUT_MS = 15_000;

class RetryableError extends Error {}

export function createNotchxApi(
  baseUrl: string,
  trace: Trace,
  fetcher: typeof fetch = fetch,
  delaysMs: readonly number[] = RETRY_DELAYS_MS,
): NotchxApi {
  async function request(url: string): Promise<unknown> {
    let response: Response;
    try {
      response = await fetcher(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch {
      throw new RetryableError(`Could not reach ${url}`);
    }
    if (response.status === 429 || response.status >= 500) {
      throw new RetryableError(`${url} answered ${String(response.status)}`);
    }
    if (!response.ok) {
      throw new Error(`${url} answered ${String(response.status)}`);
    }
    return response.json();
  }

  async function get<T>(path: string, schema: z.ZodType<T>, attempt = 0): Promise<Cited<T>> {
    const url = new URL(path, baseUrl).href;
    try {
      const data = schema.parse(await request(url));
      return { data, cite: trace.cite('api', url) };
    } catch (error) {
      const delay = delaysMs[attempt];
      if (delay === undefined || !(error instanceof RetryableError)) {
        throw error;
      }
      await sleep(delay);
      return get(path, schema, attempt + 1);
    }
  }

  return {
    async seasons() {
      const { data, cite } = await get('/v1/league', seasonsSchema);
      return { data: data.seasons, cite };
    },
    ratings: () => get('/v1/ratings', ratingsSchema),
    check: (address, minimum) =>
      get(`/v1/check/${encodeURIComponent(address)}?min=${minimum}`, checkSchema),
  };
}
