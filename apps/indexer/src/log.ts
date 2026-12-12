import { CoingeckoError } from '@notchx/coingecko';

type Level = 'info' | 'warn' | 'error';

/** One JSON object per line: info to stdout, warnings and errors to stderr. */
export function log(level: Level, message: string, fields: Record<string, unknown> = {}): void {
  const stream = level === 'info' ? process.stdout : process.stderr;
  stream.write(
    `${JSON.stringify({ time: new Date().toISOString(), level, message, ...fields })}\n`,
  );
}

/** Loggable fields for an error. CoingeckoError messages never contain the API key. */
export function errorFields(error: unknown): Record<string, unknown> {
  if (error instanceof CoingeckoError) {
    return { error: error.message, kind: error.kind, status: error.status, path: error.path };
  }
  return { error: error instanceof Error ? error.message : JSON.stringify(error) };
}
