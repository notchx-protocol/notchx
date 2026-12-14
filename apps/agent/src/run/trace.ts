/** One piece of data the agent read: an API response or a Solana account. */
export interface Source {
  readonly id: string;
  readonly kind: 'api' | 'solana';
  /** The URL, or the RPC method and account. */
  readonly ref: string;
  readonly at: string;
}

/** A value and the id of the source it was read from. */
export interface Cited<T> {
  readonly data: T;
  readonly cite: string;
}

/** Numbers every source, so each decision can cite the data behind its figures. */
export class Trace {
  readonly sources: Source[] = [];

  cite(kind: Source['kind'], reference: string): string {
    const id = `s${String(this.sources.length + 1)}`;
    this.sources.push({ id, kind, ref: reference, at: new Date().toISOString() });
    return id;
  }
}
