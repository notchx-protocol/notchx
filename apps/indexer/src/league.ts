import { createHash } from 'node:crypto';

import { createSolanaRpc } from '@solana/kit';

import {
  accountBytes,
  cancelInstruction,
  configAddress,
  createSeasonInstruction,
  decodeEntry,
  decodeReceipt,
  decodeSeason,
  ENTRY_SEASON_OFFSET,
  ENTRY_SIZE,
  entryAddress,
  initConfigInstruction,
  LEAGUE_PROGRAM,
  LEAGUE_TREASURY,
  RECEIPT_PROGRAM,
  RECEIPT_SIZE,
  scoreSeason,
  SEASON_SIZE,
  seasonAddress,
  SETTLE_WINDOW_SECONDS,
  settleInstruction,
} from '@notchx/programs';
import type { Entry, LeaguePrice, Receipt, Season } from '@notchx/programs';
import type { Sender } from '@notchx/programs/send';
import type { LeagueSeasonRecord, Store } from '@notchx/store';

import { errorFields, log } from './log.ts';

import type { Address, Base58EncodedBytes } from '@solana/kit';

/** What the league needs from Solana: its accounts and every receipt. */
export interface LeagueChain {
  /** Whether the arena's config exists. */
  hasConfig(): Promise<boolean>;
  seasons(): Promise<Season[]>;
  entries(season: Address): Promise<Entry[]>;
  receipts(): Promise<Receipt[]>;
}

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

export function createLeagueChain(rpcUrl: string): LeagueChain {
  type AccountFilter =
    | { readonly dataSize: bigint }
    | {
        readonly memcmp: {
          readonly offset: bigint;
          readonly bytes: Base58EncodedBytes;
          readonly encoding: 'base58';
        };
      };
  const rpc = createSolanaRpc(rpcUrl);
  async function read<T>(
    program: Address,
    filters: readonly AccountFilter[],
    decode: (address: Address, data: Uint8Array) => T | undefined,
  ): Promise<T[]> {
    const accounts = await rpc.getProgramAccounts(program, { encoding: 'base64', filters }).send();
    return accounts.flatMap(
      ({ pubkey, account }) => decode(pubkey, accountBytes(account.data[0])) ?? [],
    );
  }
  return {
    hasConfig: async () => {
      const { value } = await rpc
        .getAccountInfo(await configAddress(), {
          encoding: 'base64',
          dataSlice: { offset: 0, length: 0 },
        })
        .send();
      return value !== null;
    },
    seasons: () => read(LEAGUE_PROGRAM, [{ dataSize: BigInt(SEASON_SIZE) }], decodeSeason),
    entries: (season) =>
      read(
        LEAGUE_PROGRAM,
        [
          { dataSize: BigInt(ENTRY_SIZE) },
          {
            memcmp: {
              offset: BigInt(ENTRY_SEASON_OFFSET),
              bytes: season,
              encoding: 'base58',
            },
          },
        ],
        decodeEntry,
      ),
    receipts: () => read(RECEIPT_PROGRAM, [{ dataSize: BigInt(RECEIPT_SIZE) }], decodeReceipt),
  };
}

function pricesByMint(store: Store): Map<string, LeaguePrice[]> {
  return Map.groupBy(store.priceObservations(), (observation) => observation.address);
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
  context: { now: number; receipts: readonly Receipt[]; prices: Map<string, LeaguePrice[]> },
): Promise<'settled' | 'cancelled' | 'scored'> {
  const entries = await options.chain.entries(season.address);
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
  let outcome: 'settled' | 'cancelled' | 'scored' = 'scored';
  if (isDue) {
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
  if (await options.chain.hasConfig()) {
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

/** Opens the next season when none takes entries. */
async function openSeason(options: LeagueOptions, seasons: readonly Season[], now: number) {
  if (seasons.some((season) => season.status === 'open' && now < season.endsAt)) {
    return null;
  }
  const id = Math.max(0, ...seasons.map((season) => season.id)) + 1;
  try {
    await options.send([
      createSeasonInstruction({
        config: await configAddress(),
        season: await seasonAddress(id),
        id,
        entryFee: options.config.entryFee,
        startsAt: now,
        endsAt: now + options.config.seasonHours * 3600,
        feeBps: options.config.feeBps,
      }),
    ]);
    return id;
  } catch (error) {
    log('warn', 'Could not open a league season', { season: id, ...errorFields(error) });
    return null;
  }
}

/**
 * Runs the league after an indexer run: scores every season from Solana's receipts and the
 * hourly prices NotchX records, closes the seasons that ended and opens the next one.
 */
export async function runLeague(options: LeagueOptions): Promise<LeagueSummary> {
  const now = Math.floor((options.now ?? (() => new Date()))().getTime() / 1000);
  await forgetOtherPrograms(options.store);
  if (!(await isConfigured(options))) {
    return { scored: 0, settled: [], cancelled: [], opened: null };
  }
  const [seasons, receipts] = await Promise.all([
    options.chain.seasons(),
    options.chain.receipts(),
  ]);
  const context = { now, receipts, prices: pricesByMint(options.store) };
  const settled: number[] = [];
  const cancelled: number[] = [];
  const oldestFirst = seasons.toSorted((left, right) => left.id - right.id);
  for (const season of oldestFirst) {
    const stored = options.store.leagueSeason(season.id);
    if (stored?.final === true) {
      options.store.saveLeagueSeason({ ...stored, ...stateOf(season) });
      continue;
    }
    // ponytail: one season at a time keeps RPC calls low; seasons never overlap today.
    // eslint-disable-next-line no-await-in-loop -- see above.
    const outcome = await updateSeason(options, season, context);
    if (outcome === 'settled') settled.push(season.id);
    else if (outcome === 'cancelled') cancelled.push(season.id);
  }
  const opened = await openSeason(options, seasons, now);
  return { scored: seasons.length, settled, cancelled, opened };
}
