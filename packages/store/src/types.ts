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

/** Token metadata from GeckoTerminal. Unvetted unless `gtVerified`; links are https only. */
export interface TokenMetadata {
  readonly imageUrl: string | null;
  readonly largeImageUrl: string | null;
  readonly websites: readonly string[];
  readonly twitterHandle: string | null;
  readonly telegramHandle: string | null;
  readonly discordUrl: string | null;
  readonly farcasterUrl: string | null;
  readonly description: string | null;
  readonly categories: readonly string[];
  readonly coingeckoCoinId: string | null;
  readonly gtVerified: boolean;
}

export interface RatingEntry {
  readonly token: TokenIdentity;
  readonly rating: Rating;
  readonly market: MarketSnapshot;
  /** Not part of the committed payload. */
  readonly metadata?: TokenMetadata;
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
  readonly metadata: TokenMetadata | null;
}

export type RatingActionKind = 'initial' | 'upgrade' | 'downgrade';

export interface RatingAction extends TokenIdentity {
  readonly runId: number;
  readonly asOf: string;
  readonly kind: RatingActionKind;
  readonly grade: Grade;
  readonly previousGrade: Grade | null;
  readonly score: number;
  readonly imageUrl: string | null;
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

/** The candle lengths NotchX records: 5 minutes for open calls, an hour for rated tokens. */
export type CandleTimeframe = '5m' | '1h';

/** An OHLC candle as Coingecko reports it: open time in Unix seconds, prices and volume in USD. */
export interface CandleQuote {
  readonly timestamp: number;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  readonly volume: number;
}

/** A recorded candle of a token's main pool, in USD. */
export interface StoredCandle {
  /** Open time, Unix seconds. */
  readonly startAt: number;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  readonly volumeUsd: number;
  /** The pool it came from: the token's main pool when it was recorded. */
  readonly pool: string;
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

/** A league season as NotchX last scored it, with its state on Solana at the time. */
export interface LeagueSeasonRecord {
  readonly id: number;
  /** The season account. */
  readonly address: string;
  readonly status: 'open' | 'settled' | 'refunding';
  /** Lamports, as a decimal string. */
  readonly entryFee: string;
  /** Unix seconds. */
  readonly startsAt: number;
  readonly endsAt: number;
  readonly feeBps: number;
  readonly entrants: number;
  /** Lamports held for the season, as a decimal string. */
  readonly pot: string;
  readonly winner: string | null;
  /** The scores as published: exactly the text `resultSha256` hashes. */
  readonly result: string;
  readonly resultSha256: string;
  /** Whether this result is the one settled or cancelled on Solana; it never changes after. */
  readonly final: boolean;
  /** The settle or cancel transaction. */
  readonly signature: string | null;
  readonly scoredAt: string;
}

/** The program accounts apps/chain indexes, by the type its Carbon decoders give them. */
export type ChainAccountKind = 'bet' | 'config' | 'entry' | 'receipt' | 'season';

/** A program account's address and its data, as stored on Solana. */
export interface ChainAccount {
  readonly address: string;
  readonly data: Uint8Array;
}
