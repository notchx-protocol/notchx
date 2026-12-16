import { SETTLE_WINDOW_SECONDS } from '@notchx/programs';
import type { SeasonResult } from '@notchx/programs';
import type { LeagueSeasonRecord } from '@notchx/store';

import { explorerUrl } from '../http/explorer.ts';

/** League seasons run on devnet only. */
export const LEAGUE_CLUSTER = 'devnet';

const isoOf = (unix: number) => new Date(unix * 1000).toISOString();

/** A season with links, ISO times and standings that count calls instead of listing them. */
export function seasonSummary(season: LeagueSeasonRecord) {
  const result = JSON.parse(season.result) as SeasonResult;
  return {
    id: season.id,
    address: season.address,
    explorerUrl: explorerUrl(`account/${season.address}`, LEAGUE_CLUSTER),
    status: season.status,
    startsAt: isoOf(season.startsAt),
    endsAt: isoOf(season.endsAt),
    /** After this, an unsettled season refunds every entry. */
    refundsFrom: isoOf(season.endsAt + SETTLE_WINDOW_SECONDS),
    entryFeeLamports: season.entryFee,
    feeBps: season.feeBps,
    entrants: season.entrants,
    potLamports: season.pot,
    winner: season.winner,
    /** Whether the scores below are the ones settled or cancelled on Solana. */
    final: season.final,
    resultSha256: season.resultSha256,
    resultPath: `/v1/league/${season.id}/result`,
    settlement:
      season.signature === null
        ? null
        : {
            signature: season.signature,
            explorerUrl: explorerUrl(`tx/${season.signature}`, LEAGUE_CLUSTER),
          },
    scoredAt: season.scoredAt,
    rules: result.rules,
    standings: result.standings.map(({ calls, ...standing }) => ({
      ...standing,
      calls: calls.length,
    })),
  };
}
