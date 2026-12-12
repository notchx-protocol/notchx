import 'server-only';

import { z } from 'zod';

const schema = z.object({
  /** Where the server reaches apps/api, e.g. http://api:8787 inside Docker. */
  NOTCHX_API_URL: z.url().default('http://localhost:8787'),
  /** Where browsers reach apps/api, for in-browser verification. Defaults to NOTCHX_API_URL. */
  NOTCHX_PUBLIC_API_URL: z.url().optional(),
  /** Solana RPC the browser queries to read run commitments. */
  SOLANA_RPC_URL: z.url().default('https://api.devnet.solana.com'),
  /** Public origin of this app, for absolute links and share images. */
  SITE_URL: z.url().default('http://localhost:3000'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('production'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
}

export const env = {
  ...parsed.data,
  NOTCHX_PUBLIC_API_URL: parsed.data.NOTCHX_PUBLIC_API_URL ?? parsed.data.NOTCHX_API_URL,
};
