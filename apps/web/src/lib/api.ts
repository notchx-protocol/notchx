import 'server-only';

import { env } from '@/env';
import type { Grade } from '@notchx/grading';
import type { GradeMix, RatedToken, RatingAction, TrackRecord } from '@notchx/store';

export interface Meta {
  readonly source: string;
  readonly disclaimer: string;
}

export interface Commitment {
  readonly signature: string;
  readonly cluster: string;
  readonly committedAt: string;
  readonly explorerUrl: string;
}

export interface RunSummary {
  readonly id: number;
  readonly asOf: string;
  readonly methodology: string;
  readonly tokenCount: number;
  readonly payloadSha256: string;
  readonly payloadPath: string;
  readonly commitment: Commitment | null;
}

export interface HistoryPoint {
  readonly runId: number;
  readonly asOf: string;
  readonly grade: Grade;
  readonly score: number;
}

export interface PricePoint {
  readonly runId: number;
  readonly observedAt: string;
  readonly priceUsd: number;
}

/** A token's live grade on Solana, as a Solana Attestation Service attestation. */
export interface TokenAttestation {
  readonly address: string;
  readonly runId: number;
  readonly signature: string;
  readonly cluster: string;
  readonly credential: string;
  readonly schema: string;
  readonly program: string;
  readonly explorerUrl: string;
}

export interface Methodology {
  readonly version: string;
  readonly scale: readonly { readonly grade: Grade; readonly minScore: number }[];
  readonly investmentGradeFloor: Grade;
  readonly factors: readonly {
    readonly id: string;
    readonly weight: number;
    readonly description: string;
  }[];
  readonly caps: readonly {
    readonly id: string;
    readonly maxGrade: Grade;
    readonly description: string;
  }[];
  readonly scoring: string;
  readonly pools: string;
  readonly missingData: string;
}

/** Validated before it reaches a URL: base58, 32–44 characters. */
export const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** GET from apps/api, cached for 60 seconds. `undefined` on 404. */
async function get<T>(path: string): Promise<T | undefined> {
  const response = await fetch(new URL(path, env.NOTCHX_API_URL), { next: { revalidate: 60 } });
  if (response.status === 404) {
    return undefined;
  }
  if (!response.ok) {
    throw new Error(`NotchX API responded ${String(response.status)} for ${path}`);
  }
  return (await response.json()) as T;
}

export async function getRatings() {
  return get<{ meta: Meta; run: RunSummary | null; ratings: RatedToken[] }>('/v1/ratings');
}

export async function getToken(address: string) {
  return SOLANA_ADDRESS.test(address)
    ? get<{
        meta: Meta;
        /** False once the token left the rated universe: `rating` is then its last one. */
        current: boolean;
        rating: RatedToken;
        run: RunSummary | null;
        history: HistoryPoint[];
        prices: PricePoint[];
        attestation: TokenAttestation | null;
      }>(`/v1/ratings/${address}`)
    : undefined;
}

export async function getActions(limit: number) {
  return get<{ meta: Meta; actions: RatingAction[] }>(`/v1/actions?limit=${String(limit)}`);
}

export async function getRun(id: number) {
  return get<{ run: RunSummary }>(`/v1/runs/${String(id)}`);
}

export async function getMethodology() {
  return get<{ methodology: Methodology }>('/v1/methodology');
}

export async function getTrackRecord() {
  return get<{ meta: Meta; trackRecord: TrackRecord }>('/v1/track-record');
}

export async function getGradeMix(runs: number) {
  return get<{ runs: GradeMix[] }>(`/v1/grade-mix?runs=${String(runs)}`);
}

export interface LeagueStanding {
  readonly rank: number;
  readonly player: string;
  readonly joinedAt: number;
  /** Calls counted this season. */
  readonly calls: number;
  readonly pricedCalls: number;
  /** Mean change of the priced calls, in percent points. */
  readonly average: number | null;
  readonly eligible: boolean;
}

export interface LeagueSeason {
  readonly id: number;
  readonly address: string;
  readonly explorerUrl: string;
  readonly status: 'open' | 'settled' | 'refunding';
  readonly startsAt: string;
  readonly endsAt: string;
  readonly refundsFrom: string;
  readonly entryFeeLamports: string;
  readonly feeBps: number;
  readonly entrants: number;
  readonly potLamports: string;
  readonly winner: string | null;
  readonly final: boolean;
  readonly resultSha256: string;
  readonly resultPath: string;
  readonly settlement: { readonly signature: string; readonly explorerUrl: string } | null;
  readonly scoredAt: string;
  readonly rules: {
    readonly version: string;
    readonly entryDelaySeconds: number;
    readonly minPricedCalls: number;
  };
  readonly standings: readonly LeagueStanding[];
}

export async function getLeague() {
  return get<{
    meta: Meta;
    program: { address: string; cluster: string };
    seasons: LeagueSeason[];
  }>('/v1/league');
}

/** One agent in a season's book: what was bet on it, by how many bets; lamports are strings. */
export interface BookEntry {
  readonly player: string;
  readonly staked: string;
  readonly weight: string;
  readonly backers: number;
}

export async function getBook(id: number) {
  return get<{ entries: BookEntry[] }>(`/v1/league/${String(id)}/book`);
}

/** A season's published scores, every call with its entry and exit price. */
export interface SeasonResult {
  readonly standings: readonly {
    readonly player: string;
    readonly calls: readonly {
      readonly receipt: string;
      readonly mint: string;
      readonly change: number | null;
      /** The last price the season scored it at, in Unix seconds; null while unpriced. */
      readonly exit: { readonly at: number } | null;
    }[];
  }[];
}

export async function getSeasonResult(id: number) {
  return get<SeasonResult>(`/v1/league/${String(id)}/result`);
}

/** How each agent's average moved through a season, run by run; times in Unix seconds. */
export interface SeasonRace {
  readonly season: {
    readonly id: number;
    readonly startsAt: number;
    readonly lockAt: number;
    readonly endsAt: number;
  };
  readonly series: readonly {
    readonly player: string;
    readonly points: readonly { readonly at: number; readonly average: number }[];
    readonly calls: readonly number[];
  }[];
}

/** Extra to the standings, so undefined when it cannot be read rather than failing the page. */
export async function getSeasonRace(id: number) {
  try {
    return await get<SeasonRace>(`/v1/league/${String(id)}/race`);
  } catch {
    return;
  }
}

/** A wallet's nickname, read fresh because its owner can change it; null without one or on error. */
export async function getNickname(address: string): Promise<string | null> {
  try {
    const response = await fetch(new URL(`/v1/profiles/${address}`, env.NOTCHX_API_URL), {
      cache: 'no-store',
    });
    if (!response.ok) {
      return null;
    }
    const body = (await response.json()) as { nickname: string | null };
    return body.nickname;
  } catch {
    return null;
  }
}
