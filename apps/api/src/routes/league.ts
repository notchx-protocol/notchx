import { Hono } from 'hono';

import { LEAGUE_PROGRAM } from '@notchx/programs';
import type { SeasonResult } from '@notchx/programs';

import { LEAGUE_META } from '../http/meta.ts';
import { idSchema } from '../http/parameters.ts';
import { LEAGUE_CLUSTER, seasonSummary } from '../presenters/season.ts';

import type { ApiDependencies } from '../dependencies.ts';

/** League seasons as NotchX last scored them, and their published scores. */
export function leagueRoutes({ store }: ApiDependencies): Hono {
  const routes = new Hono();

  routes.get('/', (c) =>
    c.json({
      meta: LEAGUE_META,
      program: { address: LEAGUE_PROGRAM, cluster: LEAGUE_CLUSTER },
      seasons: store.leagueSeasons(10).map((season) => seasonSummary(season)),
    }),
  );

  routes.get('/:id', (c) => {
    const id = idSchema.safeParse(c.req.param('id'));
    const season = id.success ? store.leagueSeason(id.data) : undefined;
    if (season === undefined) {
      return c.json({ error: 'season_not_found' }, 404);
    }
    const { standings } = JSON.parse(season.result) as SeasonResult;
    return c.json({ meta: LEAGUE_META, season: { ...seasonSummary(season), standings } });
  });

  /** The exact text NotchX hashed: sha256(body) equals the hash stored in the season account. */
  routes.get('/:id/result', (c) => {
    const id = idSchema.safeParse(c.req.param('id'));
    const season = id.success ? store.leagueSeason(id.data) : undefined;
    return season === undefined
      ? c.json({ error: 'season_not_found' }, 404)
      : c.body(season.result, 200, { 'Content-Type': 'application/json; charset=utf-8' });
  });

  return routes;
}
