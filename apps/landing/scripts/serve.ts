/**
 * Serves the landing page on localhost. Links and live figures point at a local web app and API
 * instead of notchx.site, so the page works next to `pnpm api` and `pnpm web`.
 *
 *   pnpm landing                                  # API on :8787, web app on :3000
 *   pnpm landing --api https://api.notchx.site    # live figures from production
 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { parseArgs } from 'node:util';

import type { IncomingMessage, ServerResponse } from 'node:http';

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '3001' },
    api: { type: 'string', default: 'http://localhost:8787' },
    app: { type: 'string', default: 'http://localhost:3000' },
  },
});

const ROOT = path.join(import.meta.dirname, '../public');
const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

async function body(file: string): Promise<Buffer | string> {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- file is checked to sit inside ROOT.
  const bytes = await readFile(file);
  return path.extname(file) === '.html'
    ? bytes
        .toString()
        .replaceAll('https://api.notchx.site', () => values.api)
        .replaceAll('https://app.notchx.site', () => values.app)
    : bytes;
}

async function serve(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  // Clean URLs, as nginx serves them: /terms is terms.html.
  const name = pathname === '/' ? 'index.html' : pathname;
  const file = path.join(ROOT, path.extname(name) === '' ? `${name}.html` : name);
  const type = TYPES[path.extname(file)];
  if (type === undefined || !file.startsWith(`${ROOT}${path.sep}`)) {
    response.writeHead(404).end();
    return;
  }
  let content: Buffer | string;
  try {
    content = await body(file);
  } catch {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { 'content-type': type }).end(content);
}

const server = createServer((request, response) => {
  void serve(request, response);
});

server.listen(Number(values.port), '127.0.0.1', () => {
  process.stdout.write(
    `Landing on http://localhost:${values.port} (API ${values.api}, app ${values.app})\n`,
  );
});
