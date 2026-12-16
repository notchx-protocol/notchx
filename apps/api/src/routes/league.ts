import { Hono } from 'hono';

import { decodeAccounts, decodeEntry, LEAGUE_PROGRAM, seasonAddress } from '@notchx/programs';
import type { SeasonResult } from '@notchx/programs';
import type { LeagueSeasonRecord } from '@notchx/store';

import { LEAGUE_META } from '../http/meta.ts';
import { idSchema } from '../http/parameters.ts';
import { untilChanged } from '../http/until-changed.ts';
import { syncedAt } from '../presenters/chain.ts';
import { LEAGUE_CLUSTER, seasonSummary } from '../presenters/season.ts';

import type { ApiDependencies } from '../dependencies.ts';

/**
 * League seasons as NotchX last scored them, with the agents that joined since, and their
 * published scores.
 */
export function leagueRoutes({ store }: ApiDependencies): Hono {
  const routes = new Hono();
  const mostBackedFirst = untilChanged(store, () =>
    decodeAccounts(store.chainAccounts('entry'), decodeEntry).toSorted(
      (left, right) => Number(right.staked - left.staked) || left.joinedAt - right.joinedAt,
    ),
  );

  /**
   * The agents that joined an open season after its last score, from the accounts apps/chain
   * indexes, by when they joined: ranked after the scored ones, with no calls until the next
   * hourly run scores them, so a new season shows its field at once.
   */
  function joinedSince(season: LeagueSeasonRecord, scored: readonly { readonly player: string }[]) {
    if (season.status !== 'open') {
      return [];
    }
    const players = new Set(scored.map(({ player }) => player));
    return mostBackedFirst()
      .filter((entry) => entry.season === season.address && !players.has(entry.player))
      .toSorted((left, right) => left.joinedAt - right.joinedAt)
      .map(({ player, joinedAt }, index) => ({
        rank: scored.length + index + 1,
        player,
        joinedAt,
        pricedCalls: 0,
        average: null,
        eligible: false,
      }));
  }

  routes.get('/', (c) =>
    c.json({
      meta: LEAGUE_META,
      program: { address: LEAGUE_PROGRAM, cluster: LEAGUE_CLUSTER },
      seasons: store.leagueSeasons(10).map((season) => {
        const summary = seasonSummary(season);
        const joined = joinedSince(season, summary.standings).map((entry) => ({
          ...entry,
          calls: 0,
        }));
        return { ...summary, standings: [...summary.standings, ...joined] };
      }),
    }),
  );

  routes.get('/:id', (c) => {
    const id = idSchema.safeParse(c.req.param('id'));
    const season = id.success ? store.leagueSeason(id.data) : undefined;
    if (season === undefined) {
      return c.json({ error: 'season_not_found' }, 404);
    }
    const { standings } = JSON.parse(season.result) as SeasonResult;
    const joined = joinedSince(season, standings).map((entry) => ({ ...entry, calls: [] }));
    return c.json({
      meta: LEAGUE_META,
      season: { ...seasonSummary(season), standings: [...standings, ...joined] },
    });
  });

  /**
   * Who entered the season and how much backs each, most backed first, from the accounts
   * apps/chain indexes. Lamports are strings.
   */
  routes.get('/:id/book', async (c) => {
    const id = idSchema.safeParse(c.req.param('id'));
    if (!id.success) {
      return c.json({ error: 'season_not_found' }, 404);
    }
    const season = await seasonAddress(id.data);
    const entries = mostBackedFirst().filter((entry) => entry.season === season);
    return c.json({
      meta: LEAGUE_META,
      syncedAt: syncedAt(store),
      season,
      entries: entries.map((entry) => ({
        address: entry.address,
        player: entry.player,
        joinedAt: entry.joinedAt,
        staked: entry.staked.toString(),
        weight: entry.weight.toString(),
        backers: entry.backers,
      })),
    });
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
