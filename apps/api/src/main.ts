import { mkdirSync } from 'node:fs';
import path from 'node:path';

import { serve } from '@hono/node-server';

import { openStore } from '@notchx/store';

import { createApp } from './app.ts';
import { loadEnv } from './env.ts';

const env = loadEnv();
// eslint-disable-next-line security/detect-non-literal-fs-filename -- DATABASE_PATH is validated configuration, not user input.
mkdirSync(path.dirname(env.DATABASE_PATH), { recursive: true });
const store = openStore(env.DATABASE_PATH);
const app = createApp({
  store,
  corsOrigins: env.CORS_ORIGINS,
  trackRecordFromRun: env.TRACK_RECORD_FROM_RUN,
  appUrl: env.APP_URL,
  publicUrl: env.PUBLIC_API_URL,
});

const server = serve({ fetch: app.fetch, port: env.PORT }, ({ port }) => {
  process.stdout.write(`${JSON.stringify({ level: 'info', message: 'API listening', port })}\n`);
});

function shutdown(): void {
  server.close(() => {
    store.close();
  });
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
