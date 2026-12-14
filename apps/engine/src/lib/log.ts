import { isSolanaError } from '@solana/kit';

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
  if (isSolanaError(error)) {
    // Production builds of @solana/kit reduce messages to a code; the context says what happened.
    // Only these two fields: the rest can carry RPC headers.
    const { __code: code, statusCode } = error.context as { __code: number; statusCode?: number };
    return { error: error.message, code, statusCode };
  }
  return { error: error instanceof Error ? error.message : JSON.stringify(error) };
}
