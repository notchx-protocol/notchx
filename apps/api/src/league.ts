import { Hono } from 'hono';
import { z } from 'zod';

import { LEAGUE_PROGRAM, SETTLE_WINDOW_SECONDS } from '@notchx/programs';
import type { SeasonResult } from '@notchx/programs';
import type { LeagueSeasonRecord, Store } from '@notchx/store';

const seasonIdSchema = z.coerce.number().int().min(1);
const CLUSTER = 'devnet';

/** Sent with every league response. */
export const LEAGUE_META = {
  source:
    'Calls are NotchX receipts on Solana. Prices are the hourly prices NotchX records from GeckoTerminal via the Coingecko API (https://www.coingecko.com/en/api).',
  disclaimer:
    'A devnet prototype: entry fees are test SOL with no value. NotchX scores and settles each season; nothing here is investment advice.',
} as const;

const explorer = (path: string) => `https://explorer.solana.com/${path}?cluster=${CLUSTER}`;
const isoOf = (unix: number) => new Date(unix * 1000).toISOString();

function summary(season: LeagueSeasonRecord) {
  const result = JSON.parse(season.result) as SeasonResult;
  return {
    id: season.id,
    address: season.address,
    explorerUrl: explorer(`address/${season.address}`),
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
        : { signature: season.signature, explorerUrl: explorer(`tx/${season.signature}`) },
    scoredAt: season.scoredAt,
    rules: result.rules,
    standings: result.standings.map(({ calls, ...standing }) => ({
      ...standing,
      calls: calls.length,
    })),
  };
}

/** League seasons as NotchX last scored them, and their published scores. */
export function leagueRoutes(store: Store): Hono {
  const routes = new Hono();

  routes.get('/', (c) =>
    c.json({
      meta: LEAGUE_META,
      program: { address: LEAGUE_PROGRAM, cluster: CLUSTER },
      seasons: store.leagueSeasons(10).map((season) => summary(season)),
    }),
  );

  routes.get('/:id', (c) => {
    const id = seasonIdSchema.safeParse(c.req.param('id'));
    const season = id.success ? store.leagueSeason(id.data) : undefined;
    if (season === undefined) {
      return c.json({ error: 'season_not_found' }, 404);
    }
    const { standings } = JSON.parse(season.result) as SeasonResult;
    return c.json({ meta: LEAGUE_META, season: { ...summary(season), standings } });
  });

  /** The exact text NotchX hashed: sha256(body) equals the hash stored in the season account. */
  routes.get('/:id/result', (c) => {
    const id = seasonIdSchema.safeParse(c.req.param('id'));
    const season = id.success ? store.leagueSeason(id.data) : undefined;
    return season === undefined
      ? c.json({ error: 'season_not_found' }, 404)
      : c.body(season.result, 200, { 'Content-Type': 'application/json; charset=utf-8' });
  });

  return routes;
}
