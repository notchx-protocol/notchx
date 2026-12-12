export type CoingeckoErrorKind =
  'http' | 'rate_limited' | 'timeout' | 'network' | 'invalid_response';

export interface CoingeckoErrorDetails {
  readonly kind: CoingeckoErrorKind;
  readonly message: string;
  /** API path without the base URL or query string. Never contains the API key. */
  readonly path: string;
  readonly status?: number;
  readonly retryAfterSeconds?: number | null;
}

/** Every failed request rejects with this error. Messages never include the API key. */
export class CoingeckoError extends Error {
  override readonly name = 'CoingeckoError';
  readonly kind: CoingeckoErrorKind;
  readonly path: string;
  readonly status: number | null;
  readonly retryAfterSeconds: number | null;

  constructor(details: CoingeckoErrorDetails, options?: ErrorOptions) {
    super(details.message, options);
    this.kind = details.kind;
    this.path = details.path;
    this.status = details.status ?? null;
    this.retryAfterSeconds = details.retryAfterSeconds ?? null;
  }
}
