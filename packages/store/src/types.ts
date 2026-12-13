import type { Grade, Rating } from '@notchx/grading';

/** Market figures from Coingecko at rating time, kept for display next to the grade. */
export interface MarketSnapshot {
  readonly priceUsd: number | null;
  readonly fdvUsd: number | null;
  readonly marketCapUsd: number | null;
  readonly reserveUsd: number | null;
  readonly volumeUsd24h: number | null;
  readonly priceChangePercent24h: number | null;
  readonly mainPoolAddress: string | null;
  readonly dexId: string | null;
}

export interface TokenIdentity {
  readonly address: string;
  readonly name: string;
  readonly symbol: string;
}

export interface RatingEntry {
  readonly token: TokenIdentity;
  readonly rating: Rating;
  readonly market: MarketSnapshot;
}

export interface NewRun {
  /** ISO timestamps. */
  readonly startedAt: string;
  readonly asOf: string;
  readonly methodology: string;
  /** The exact bytes whose SHA-256 is committed on Solana. Served verbatim for verification. */
  readonly payload: string;
  readonly payloadSha256: string;
  readonly entries: readonly RatingEntry[];
}

export interface Commitment {
  /** Solana transaction signature. */
  readonly signature: string;
  readonly cluster: string;
  readonly committedAt: string;
}

export interface RatedToken extends TokenIdentity {
  readonly runId: number;
  readonly asOf: string;
  readonly grade: Grade;
  /** The token's grade in its previous rating, if any. */
  readonly previousGrade: Grade | null;
  readonly score: number;
  readonly rating: Rating;
  readonly market: MarketSnapshot;
}

export type RatingActionKind = 'initial' | 'upgrade' | 'downgrade';

export interface RatingAction extends TokenIdentity {
  readonly runId: number;
  readonly asOf: string;
  readonly kind: RatingActionKind;
  readonly grade: Grade;
  readonly previousGrade: Grade | null;
  readonly score: number;
}

export interface RunRecord {
  readonly id: number;
  readonly startedAt: string;
  readonly asOf: string;
  readonly methodology: string;
  readonly tokenCount: number;
  readonly payload: string;
  readonly payloadSha256: string;
  readonly commitment: Commitment | null;
}

export interface PriceQuote {
  readonly address: string;
  readonly priceUsd: number;
}

export interface PriceObservation extends PriceQuote {
  readonly runId: number;
  /** ISO timestamp of the run that observed the price. */
  readonly observedAt: string;
}

/** How many tokens held each grade in one run. */
export interface GradeMix {
  readonly runId: number;
  readonly asOf: string;
  readonly counts: Readonly<Partial<Record<Grade, number>>>;
}

/** A token's live Solana Attestation Service attestation of its grade. */
export interface StoredAttestation {
  readonly tokenAddress: string;
  /** The attestation account. */
  readonly address: string;
  readonly runId: number;
  /** The transaction that wrote it. */
  readonly signature: string;
  readonly cluster: string;
  readonly credential: string;
  readonly schema: string;
}

export interface NewAttestations {
  readonly cluster: string;
  readonly credential: string;
  readonly schema: string;
  readonly attested: readonly { tokenAddress: string; address: string; signature: string }[];
}
