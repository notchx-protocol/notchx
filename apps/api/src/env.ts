import path from 'node:path';

import { z } from 'zod';

const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');

/** Blank values (as in a copied .env.example) count as unset. */
const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === '' ? undefined : value));

const schema = z.object({
  DATABASE_PATH: optionalText.transform((value) => value ?? path.join(REPO_ROOT, 'data/notchx.db')),
  PORT: z.coerce.number().int().min(1).max(65_535).default(8787),
  /** The first run the track record counts; earlier runs can be excluded as test runs. */
  TRACK_RECORD_FROM_RUN: optionalText
    .transform((value) => (value === undefined ? 1 : Number(value)))
    .pipe(z.number().int().min(1)),
  /** Public origins of the web app and of this API, for links in the Atom feed. */
  APP_URL: z.url().default('http://localhost:3000'),
  PUBLIC_API_URL: z.url().default('http://localhost:8787'),
  /** Comma-separated browser origins allowed to call the API. */
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000,http://localhost:3001')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin !== ''),
    ),
});

export type Env = z.output<typeof schema>;

/** Validates the environment. Error messages name variables, never their values. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
