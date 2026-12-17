import { createHash } from 'node:crypto';

import {
  cancelInstruction,
  configAddress,
  createSeasonInstruction,
  entryAddress,
  initConfigInstruction,
  LEAGUE_TREASURY,
  lockAt,
  isScoredByCandles,
  scoreSeason,
  seasonAddress,
  SETTLE_WINDOW_SECONDS,
  settleInstruction,
} from '@notchx/programs';
import type { LeagueCandle, LeaguePrice, Receipt, Season } from '@notchx/programs';
import type { Sender } from '@notchx/programs/send';
import type { LeagueSeasonRecord, Store } from '@notchx/store';

import { errorFields, log } from '../lib/log.ts';

import type { LeagueChain } from './chain.ts';
import type { Address } from '@solana/kit';

/** How long after a season ends a snapshot must start to hold every confirmed call in it. */
const INDEX_MARGIN_SECONDS = 60;

export interface LeagueConfig {
  readonly seasonHours: number;
  readonly entryFee: bigint;
  readonly feeBps: number;
  /** Used once, to create the arena's config. */
  readonly rakeBps: number;
  readonly backerShareBps: number;
}

export interface LeagueOptions {
  readonly store: Store;
  readonly chain: LeagueChain;
  /** Signs as the league admin. */
  readonly send: Sender;
  readonly config: LeagueConfig;
  readonly now?: () => Date;
}

export interface LeagueSummary {
  readonly scored: number;
  readonly settled: readonly number[];
  readonly cancelled: readonly number[];
  readonly opened: number | null;
}

function pricesByMint(store: Store): Map<string, LeaguePrice[]> {
  return Map.groupBy(store.priceObservations(), (observation) => observation.address);
}

/**
 * The 5-minute candles of every token called since the oldest season to score from candles
 * started, from then on.
 */
function candlesByMint(
  store: Store,
  seasons: readonly Season[],
  receipts: readonly Receipt[],
): Map<string, LeagueCandle[]> {
  const starts = seasons.filter(isScoredByCandles).map((season) => season.startsAt);
  if (starts.length === 0) {
    return new Map();
  }
  const from = Math.min(...starts);
  const mints = new Set(
    receipts.filter((receipt) => receipt.postedAt >= from).map((receipt) => receipt.mint),
  );
  return new Map([...mints].map((mint) => [mint, store.candles(mint, '5m', from)]));
}

/** The published scores and their hash, which goes on Solana when the season is settled. */
function resultDocument(result: ReturnType<typeof scoreSeason>): {
  text: string;
  sha256: string;
} {
  const text = JSON.stringify(result);
  return { text, sha256: createHash('sha256').update(text).digest('hex') };
}

function stateOf(
  season: Season,
): Pick<
  LeagueSeasonRecord,
  | 'id'
  | 'address'
  | 'status'
  | 'entryFee'
  | 'startsAt'
  | 'endsAt'
  | 'feeBps'
  | 'entrants'
  | 'pot'
  | 'winner'
> {
  return {
    id: season.id,
    address: season.address,
    status: season.status,
    entryFee: season.entryFee.toString(),
    startsAt: season.startsAt,
    endsAt: season.endsAt,
    feeBps: season.feeBps,
    entrants: season.entrants,
    pot: season.pot.toString(),
    winner: season.winner ?? null,
  };
}

/**
 * Scores one season and, once it has ended, settles it to the winner or cancels it so every
 * entry can take its fee back. A failed transaction leaves the season open for the next run.
 */
async function updateSeason(
  options: LeagueOptions,
  season: Season,
  context: {
    now: number;
    completeFrom: number;
    receipts: readonly Receipt[];
    prices: Map<string, LeaguePrice[]>;
    candles: Map<string, LeagueCandle[]>;
  },
): Promise<'settled' | 'cancelled' | 'scored'> {
  const entries = options.chain.entries(season.address);
  const result = scoreSeason({
    season: {
      id: season.id,
      address: season.address,
      startsAt: season.startsAt,
      endsAt: season.endsAt,
    },
    entries,
    receipts: context.receipts,
    prices: context.prices,
    candles: context.candles,
  });
  const { text, sha256 } = resultDocument(result);
  let record: LeagueSeasonRecord = {
    ...stateOf(season),
    result: text,
    resultSha256: sha256,
    // A season settled before this database knew it is final only if the hashes agree.
    final: season.status !== 'open' && season.resultSha256 === sha256,
    signature: null,
    scoredAt: new Date(context.now * 1000).toISOString(),
  };
  const isDue =
    season.status === 'open' &&
    context.now >= season.endsAt &&
    context.now < season.endsAt + SETTLE_WINDOW_SECONDS;
  // Settling is final: only from an index a full snapshot vouched for after the season ended.
  const isIndexed = context.completeFrom >= (season.endsAt + INDEX_MARGIN_SECONDS) * 1000;
  let outcome: 'settled' | 'cancelled' | 'scored' = 'scored';
  if (isDue && !isIndexed) {
    log('info', 'Waiting for a full chain snapshot after the season ended', { season: season.id });
  }
  if (isDue && isIndexed) {
    try {
      if (result.winner === null) {
        const signature = await options.send([
          cancelInstruction({
            config: await configAddress(),
            season: season.address,
            resultSha256: sha256,
          }),
        ]);
        record = { ...record, status: 'refunding', final: true, signature };
        outcome = 'cancelled';
      } else {
        const winner = result.winner as Address;
        const signature = await options.send([
          settleInstruction({
            config: await configAddress(),
            season: season.address,
            entry: await entryAddress(season.address, winner),
            winner,
            resultSha256: sha256,
          }),
        ]);
        record = { ...record, status: 'settled', winner, pot: '0', final: true, signature };
        outcome = 'settled';
      }
    } catch (error) {
      log('warn', 'Could not close the season; the next run tries again', {
        season: season.id,
        ...errorFields(error),
      });
    }
  }
  options.store.saveLeagueSeason(record);
  return outcome;
}

/**
 * Forgets stored seasons of another program: their addresses are not this program's season
 * addresses. Seasons are numbered per program, so they would shadow this program's.
 */
async function forgetOtherPrograms(store: Store): Promise<void> {
  const stored = store.leagueSeasons(Number.MAX_SAFE_INTEGER);
  const addresses = await Promise.all(stored.map((season) => seasonAddress(season.id)));
  for (const [index, season] of stored.entries()) {
    if (season.address === String(addresses[index])) {
      continue;
    }
    log('info', 'Forgetting a season of another league program', { season: season.id });
    store.deleteLeagueSeason(season.id);
  }
}

/** Creates the arena's config the first time; false while it does not exist. */
async function isConfigured(options: LeagueOptions): Promise<boolean> {
  if (options.chain.hasConfig()) {
    return true;
  }
  try {
    await options.send([
      initConfigInstruction({
        config: await configAddress(),
        treasury: LEAGUE_TREASURY,
        rakeBps: options.config.rakeBps,
        backerShareBps: options.config.backerShareBps,
      }),
    ]);
    log('info', 'Created the arena config', {
      rakeBps: options.config.rakeBps,
      backerShareBps: options.config.backerShareBps,
    });
    return true;
  } catch (error) {
    log('warn', 'Could not create the arena config', errorFields(error));
    return false;
  }
}

/**
 * Opens the next season once bets close on every open one, so a season always takes bets: seasons
 * overlap by half, and each one is scored and settled on its own. Returns the season as created,
 * before the chain index has read it.
 */
async function openSeason(
  options: LeagueOptions,
  seasons: readonly Season[],
  now: number,
): Promise<Season | null> {
  if (seasons.some((season) => season.status === 'open' && now < lockAt(season))) {
    return null;
  }
  const id = Math.max(0, ...seasons.map((season) => season.id)) + 1;
  const season: Season = {
    address: await seasonAddress(id),
    id,
    entryFee: options.config.entryFee,
    startsAt: now,
    endsAt: now + options.config.seasonHours * 3600,
    feeBps: options.config.feeBps,
    rakeBps: options.config.rakeBps,
    backerShareBps: options.config.backerShareBps,
    entrants: 0,
    pot: 0n,
    staked: 0n,
    bets: 0,
    escrow: 0n,
    pool: 0n,
    winnerWeight: 0n,
    status: 'open',
    winner: undefined,
    resultSha256: undefined,
  };
  try {
    await options.send([
      createSeasonInstruction({
        config: await configAddress(),
        season: season.address,
        id,
        entryFee: season.entryFee,
        startsAt: season.startsAt,
        endsAt: season.endsAt,
        feeBps: season.feeBps,
      }),
    ]);
    return season;
  } catch (error) {
    log('warn', 'Could not open a league season', { season: id, ...errorFields(error) });
    return null;
  }
}

/**
 * Runs the league after a rating run: scores every season from Solana's receipts and the
 * hourly prices NotchX records, closes the seasons that ended and opens the next one.
 */
export async function runLeague(options: LeagueOptions): Promise<LeagueSummary> {
  const now = Math.floor((options.now ?? (() => new Date()))().getTime() / 1000);
  await forgetOtherPrograms(options.store);
  if (!(await isConfigured(options))) {
    return { scored: 0, settled: [], cancelled: [], opened: null };
  }
  // Before any account read: what the snapshot vouches for is then already in what is read.
  const completeFrom = options.chain.completeFrom();
  const seasons = options.chain.seasons();
  const receipts = options.chain.receipts();
  const unsettled = seasons.filter(
    (season) => options.store.leagueSeason(season.id)?.final !== true,
  );
  const context = {
    now,
    completeFrom,
    receipts,
    prices: pricesByMint(options.store),
    candles: candlesByMint(options.store, unsettled, receipts),
  };
  const settled: number[] = [];
  const cancelled: number[] = [];
  const oldestFirst = seasons.toSorted((left, right) => left.id - right.id);
  for (const season of oldestFirst) {
    const stored = options.store.leagueSeason(season.id);
    if (stored?.final === true) {
      options.store.saveLeagueSeason({ ...stored, ...stateOf(season) });
      continue;
    }
    // One after another: at most two seasons are open at once, so the run stays short.
    // eslint-disable-next-line no-await-in-loop -- see above.
    const outcome = await updateSeason(options, season, context);
    if (outcome === 'settled') settled.push(season.id);
    else if (outcome === 'cancelled') cancelled.push(season.id);
  }
  // Stored at once, so the API and the agents see the new season now, not at the next run.
  const opened = await openSeason(options, seasons, now);
  if (opened !== null) await updateSeason(options, opened, context);
  return { scored: seasons.length, settled, cancelled, opened: opened?.id ?? null };
}
