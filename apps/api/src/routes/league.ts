import { Hono } from 'hono';

import {
  callPaths,
  decodeAccounts,
  decodeBet,
  decodeEntry,
  decodeReceipt,
  LEAGUE_PROGRAM,
  LEAGUE_RULES,
  lockAt,
  isScoredByCandles,
  NOTCHX_SEEDS,
  seasonAddress,
  seasonRace,
} from '@notchx/programs';
import type { ScoreInput, SeasonResult } from '@notchx/programs';
import type { LeagueSeasonRecord } from '@notchx/store';

import { LEAGUE_META } from '../http/meta.ts';
import { addressSchema, idSchema } from '../http/parameters.ts';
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
  /** NotchX's own bets still open: its seed and crowd wallets close theirs once paid out. */
  const notchxBets = untilChanged(store, () =>
    decodeAccounts(store.chainAccounts('bet'), decodeBet).filter((bet) =>
      NOTCHX_SEEDS.has(bet.bettor),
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

  /**
   * What the season is scored from, as NotchX scores it: its entries, their receipts in the
   * season, and the prices of the called tokens, which are 5-minute candles from
   * LEAGUE_RULES.from on, so the race and the call paths match the published result.
   */
  function scoreInput(season: LeagueSeasonRecord): ScoreInput {
    const { standings } = JSON.parse(season.result) as SeasonResult;
    const entries = [...standings, ...joinedSince(season, standings)].map(
      ({ player, joinedAt }) => ({ player, joinedAt }),
    );
    const players = new Set(entries.map(({ player }) => player));
    const receipts = decodeAccounts(store.chainAccounts('receipt'), decodeReceipt).filter(
      (receipt) =>
        players.has(receipt.caller) &&
        receipt.postedAt >= season.startsAt &&
        receipt.postedAt < season.endsAt,
    );
    const called = [...new Set<string>(receipts.map(({ mint }) => mint))];
    const isCandleSeason = isScoredByCandles(season);
    return {
      season: {
        id: season.id,
        address: season.address,
        startsAt: season.startsAt,
        endsAt: season.endsAt,
      },
      entries,
      receipts,
      prices: isCandleSeason
        ? new Map()
        : Map.groupBy(
            store.priceObservations().filter(({ address }) => called.includes(address)),
            ({ address }) => address,
          ),
      ...(isCandleSeason && {
        candles: new Map(called.map((mint) => [mint, store.candles(mint, '5m', season.startsAt)])),
      }),
    };
  }

  /**
   * How each entry's score moved through the season, scored again at every NotchX run, or at
   * every 5-minute close for a season scored from candles (see seasonRace). Times are unix
   * seconds.
   */
  function raceOf(season: LeagueSeasonRecord) {
    const input = scoreInput(season);
    const times =
      input.candles === undefined
        ? store
            .priceObservations()
            .map(({ observedAt }) => Math.floor(Date.parse(observedAt) / 1000))
        : [...input.candles].flatMap(([, candles]) =>
            candles.map(({ startAt }) => startAt + LEAGUE_RULES.candleSeconds),
          );
    const series = seasonRace(input, times);
    return {
      season: {
        id: season.id,
        startsAt: season.startsAt,
        lockAt: lockAt(season),
        endsAt: season.endsAt,
      },
      series,
    };
  }
  /** Races already worked out, until the database changes. */
  const races = untilChanged(store, () => new Map<number, ReturnType<typeof raceOf>>());
  const paths = untilChanged(store, () => new Map<string, ReturnType<typeof callPaths>>());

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

  routes.get('/:id/race', (c) => {
    const id = idSchema.safeParse(c.req.param('id'));
    const season = id.success ? store.leagueSeason(id.data) : undefined;
    if (season === undefined) {
      return c.json({ error: 'season_not_found' }, 404);
    }
    const cache = races();
    const race = cache.get(season.id) ?? raceOf(season);
    cache.set(season.id, race);
    return c.json({ meta: LEAGUE_META, ...race });
  });

  /**
   * Each call of one entry the season scores, as the published result has it, with how its
   * change moved from its entry until it left. Times are unix seconds.
   */
  routes.get('/:id/calls/:player', (c) => {
    const id = idSchema.safeParse(c.req.param('id'));
    const player = addressSchema.safeParse(c.req.param('player'));
    const season = id.success ? store.leagueSeason(id.data) : undefined;
    if (season === undefined) {
      return c.json({ error: 'season_not_found' }, 404);
    }
    if (!player.success) {
      return c.json({ error: 'player_not_found' }, 404);
    }
    const key = `${String(season.id)}:${player.data}`;
    const cache = paths();
    let calls = cache.get(key);
    if (calls === undefined) {
      const input = scoreInput(season);
      // Only entries are cached, so made-up players cannot grow the cache.
      if (input.entries.every((entry) => entry.player !== player.data)) {
        return c.json({ error: 'player_not_found' }, 404);
      }
      calls = callPaths(input, player.data);
      cache.set(key, calls);
    }
    return c.json({ meta: LEAGUE_META, season: season.id, player: player.data, calls });
  });

  /**
   * Who entered the season and how much backs each, most backed first, from the accounts
   * apps/chain indexes, with how much of it NotchX's own wallets bet. Lamports are strings.
   */
  routes.get('/:id/book', async (c) => {
    const id = idSchema.safeParse(c.req.param('id'));
    if (!id.success) {
      return c.json({ error: 'season_not_found' }, 404);
    }
    const season = await seasonAddress(id.data);
    const entries = mostBackedFirst().filter((entry) => entry.season === season);
    const own = notchxBets().filter((bet) => bet.season === season);
    return c.json({
      meta: LEAGUE_META,
      syncedAt: syncedAt(store),
      season,
      entries: entries.map((entry) => {
        const bets = own.filter((bet) => bet.agent === entry.player);
        return {
          address: entry.address,
          player: entry.player,
          joinedAt: entry.joinedAt,
          staked: entry.staked.toString(),
          weight: entry.weight.toString(),
          backers: entry.backers,
          notchxStaked: bets.reduce((sum, bet) => sum + bet.stake, 0n).toString(),
          notchxBets: bets.length,
        };
      }),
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
