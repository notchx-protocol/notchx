import { DatabaseSync } from 'node:sqlite';

import { gradeRank } from '@notchx/grading';
import type { Grade, Rating } from '@notchx/grading';

import type {
  CandleQuote,
  CandleTimeframe,
  ChainAccount,
  ChainAccountKind,
  Commitment,
  GradeMix,
  LeagueSeasonRecord,
  NewAttestations,
  StoredAttestation,
  TokenMetadata,
  MarketSnapshot,
  NewRun,
  PriceObservation,
  PriceQuote,
  RatedToken,
  RatingAction,
  RunRecord,
  StoredCandle,
} from './types.ts';
import type { SQLOutputValue } from 'node:sqlite';

type Row = Record<string, SQLOutputValue>;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS runs (
    id INTEGER PRIMARY KEY,
    started_at TEXT NOT NULL,
    as_of TEXT NOT NULL,
    methodology TEXT NOT NULL,
    token_count INTEGER NOT NULL,
    payload TEXT NOT NULL,
    payload_sha256 TEXT NOT NULL,
    commit_signature TEXT,
    commit_cluster TEXT,
    committed_at TEXT
  );
  CREATE TABLE IF NOT EXISTS tokens (
    address TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    symbol TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS ratings (
    id INTEGER PRIMARY KEY,
    run_id INTEGER NOT NULL REFERENCES runs (id),
    token_address TEXT NOT NULL REFERENCES tokens (address),
    as_of TEXT NOT NULL,
    grade TEXT NOT NULL,
    score REAL NOT NULL,
    rating_json TEXT NOT NULL,
    market_json TEXT NOT NULL,
    UNIQUE (run_id, token_address)
  );
  CREATE INDEX IF NOT EXISTS ratings_by_token ON ratings (token_address, as_of);
  -- Prices of every token ever rated, one per run: the evidence for the track record.
  CREATE TABLE IF NOT EXISTS price_observations (
    token_address TEXT NOT NULL REFERENCES tokens (address),
    run_id INTEGER NOT NULL REFERENCES runs (id),
    observed_at TEXT NOT NULL,
    price_usd REAL NOT NULL,
    PRIMARY KEY (token_address, run_id)
  );
  -- Closed OHLC candles of each token's main pool, as NotchX recorded them. The first write of
  -- a candle stays, so a later change of main pool never rewrites what was recorded.
  CREATE TABLE IF NOT EXISTS candles (
    token_address TEXT NOT NULL,
    timeframe TEXT NOT NULL CHECK (timeframe IN ('5m', '1h')),
    start_at INTEGER NOT NULL,
    pool_address TEXT NOT NULL,
    open REAL NOT NULL,
    high REAL NOT NULL,
    low REAL NOT NULL,
    close REAL NOT NULL,
    volume_usd REAL NOT NULL,
    PRIMARY KEY (token_address, timeframe, start_at)
  ) WITHOUT ROWID;
  -- Each token's live Solana Attestation Service attestation, as of the last run that wrote them.
  CREATE TABLE IF NOT EXISTS attestations (
    token_address TEXT PRIMARY KEY REFERENCES tokens (address),
    attestation_address TEXT NOT NULL,
    run_id INTEGER NOT NULL REFERENCES runs (id),
    signature TEXT NOT NULL,
    cluster TEXT NOT NULL,
    credential TEXT NOT NULL,
    schema_address TEXT NOT NULL
  );
  -- Each token's latest metadata from GeckoTerminal: logo, links, description, categories.
  CREATE TABLE IF NOT EXISTS token_metadata (
    token_address TEXT PRIMARY KEY REFERENCES tokens (address),
    metadata_json TEXT NOT NULL
  );
  -- League seasons as last scored, with their on-chain state at the time.
  CREATE TABLE IF NOT EXISTS league_seasons (
    id INTEGER PRIMARY KEY,
    address TEXT NOT NULL,
    status TEXT NOT NULL,
    entry_fee TEXT NOT NULL,
    starts_at INTEGER NOT NULL,
    ends_at INTEGER NOT NULL,
    fee_bps INTEGER NOT NULL,
    entrants INTEGER NOT NULL,
    pot TEXT NOT NULL,
    winner TEXT,
    result TEXT NOT NULL,
    result_sha256 TEXT NOT NULL,
    final INTEGER NOT NULL,
    signature TEXT,
    scored_at TEXT NOT NULL
  );
  -- The NotchX programs' accounts on Solana, kept by apps/chain (Carbon). Kept in step with
  -- SCHEMA in apps/chain/src/store.rs, so either side can create it first.
  CREATE TABLE IF NOT EXISTS chain_accounts (
    address TEXT PRIMARY KEY,
    program TEXT NOT NULL,
    kind TEXT NOT NULL,
    data BLOB NOT NULL,
    slot INTEGER NOT NULL,
    seen_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS chain_accounts_kind ON chain_accounts (kind);
  CREATE TABLE IF NOT EXISTS chain_sync (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    synced_at INTEGER NOT NULL
  );
  -- People who sign in to the app with a wallet: one nickname each. The key (nicknameKey) is
  -- unique, so look-alikes of a taken nickname are taken too.
  CREATE TABLE IF NOT EXISTS profiles (
    address TEXT PRIMARY KEY,
    nickname TEXT NOT NULL,
    nickname_key TEXT NOT NULL UNIQUE,
    updated_at INTEGER NOT NULL
  );
  -- Sign-in sessions by the SHA-256 of their token, which only the browser holds.
  CREATE TABLE IF NOT EXISTS sessions (
    token_sha256 TEXT PRIMARY KEY,
    address TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions (expires_at);
  -- Every rating with the grade of the same token's previous rating. Recreated on every open,
  -- so a changed definition reaches existing databases.
  DROP VIEW IF EXISTS ratings_with_previous;
  CREATE VIEW ratings_with_previous AS
    SELECT r.*, t.name, t.symbol, m.metadata_json,
      LAG(r.grade) OVER (PARTITION BY r.token_address ORDER BY r.as_of, r.id) AS previous_grade,
      ROW_NUMBER() OVER (PARTITION BY r.token_address ORDER BY r.as_of DESC, r.id DESC) AS recency
    FROM ratings r JOIN tokens t ON t.address = r.token_address
    LEFT JOIN token_metadata m ON m.token_address = r.token_address;
`;

/** Rated tokens' prices come from their rating's market snapshot. Run IDs from `?` up. */
const OBSERVE_RATED_PRICES = `
  INSERT OR IGNORE INTO price_observations (token_address, run_id, observed_at, price_usd)
  SELECT token_address, run_id, as_of, json_extract(market_json, '$.priceUsd') FROM ratings
  WHERE run_id >= ? AND json_extract(market_json, '$.priceUsd') > 0`;

function text(row: Row, column: string): string {
  return String(row[column]);
}

function optionalText(row: Row, column: string): string | null {
  const value = row[column];
  return value === null || value === undefined ? null : String(value);
}

function toRatedToken(row: Row): RatedToken {
  return {
    address: text(row, 'token_address'),
    name: text(row, 'name'),
    symbol: text(row, 'symbol'),
    runId: Number(row.run_id),
    asOf: text(row, 'as_of'),
    grade: text(row, 'grade') as Grade,
    previousGrade: optionalText(row, 'previous_grade') as Grade | null,
    score: Number(row.score),
    rating: JSON.parse(text(row, 'rating_json')) as Rating,
    market: JSON.parse(text(row, 'market_json')) as MarketSnapshot,
    metadata: metadataOf(row),
  };
}

function metadataOf(row: Row): TokenMetadata | null {
  const json = optionalText(row, 'metadata_json');
  return json === null ? null : (JSON.parse(json) as TokenMetadata);
}

/** Metadata that knows only a logo, for tokens priced after they left the universe. */
function logoOnly(imageUrl: string): TokenMetadata {
  return {
    imageUrl,
    largeImageUrl: null,
    websites: [],
    twitterHandle: null,
    telegramHandle: null,
    discordUrl: null,
    farcasterUrl: null,
    description: null,
    categories: [],
    coingeckoCoinId: null,
    gtVerified: false,
  };
}

function toRatingAction(row: Row): RatingAction {
  const grade = text(row, 'grade') as Grade;
  const previousGrade = optionalText(row, 'previous_grade') as Grade | null;
  let kind: RatingAction['kind'] = 'initial';
  if (previousGrade !== null) {
    kind = gradeRank(grade) < gradeRank(previousGrade) ? 'upgrade' : 'downgrade';
  }
  return {
    address: text(row, 'token_address'),
    name: text(row, 'name'),
    symbol: text(row, 'symbol'),
    runId: Number(row.run_id),
    asOf: text(row, 'as_of'),
    kind,
    grade,
    previousGrade,
    score: Number(row.score),
    imageUrl: metadataOf(row)?.imageUrl ?? null,
  };
}

function toLeagueSeason(row: Row): LeagueSeasonRecord {
  return {
    id: Number(row.id),
    address: text(row, 'address'),
    status: text(row, 'status') as LeagueSeasonRecord['status'],
    entryFee: text(row, 'entry_fee'),
    startsAt: Number(row.starts_at),
    endsAt: Number(row.ends_at),
    feeBps: Number(row.fee_bps),
    entrants: Number(row.entrants),
    pot: text(row, 'pot'),
    winner: optionalText(row, 'winner'),
    result: text(row, 'result'),
    resultSha256: text(row, 'result_sha256'),
    final: Number(row.final) === 1,
    signature: optionalText(row, 'signature'),
    scoredAt: text(row, 'scored_at'),
  };
}

function toRunRecord(row: Row): RunRecord {
  const signature = optionalText(row, 'commit_signature');
  return {
    id: Number(row.id),
    startedAt: text(row, 'started_at'),
    asOf: text(row, 'as_of'),
    methodology: text(row, 'methodology'),
    tokenCount: Number(row.token_count),
    payload: text(row, 'payload'),
    payloadSha256: text(row, 'payload_sha256'),
    commitment:
      signature === null
        ? null
        : {
            signature,
            cluster: text(row, 'commit_cluster'),
            committedAt: text(row, 'committed_at'),
          },
  };
}

export interface Store {
  /** Saves a run and its ratings in one transaction. Returns the run ID. */
  saveRun(run: NewRun): number;
  recordCommitment(runId: number, commitment: Commitment): void;
  /**
   * The latest run's ratings, best score first. Tokens that left the universe drop out
   * instead of showing a stale grade; their history stays available.
   */
  latestRatings(): RatedToken[];
  /** A token's ratings, newest first. */
  tokenHistory(address: string, limit?: number): RatedToken[];
  /** Every token's first rating in run `fromRunId` or later, oldest first. */
  initialRatings(fromRunId?: number): RatedToken[];
  /** Addresses of every token ever rated. */
  ratedAddresses(): string[];
  /** Saves prices observed during a run; non-positive and non-finite prices are dropped. */
  recordPrices(runId: number, observedAt: string, quotes: readonly PriceQuote[]): void;
  /** Every price observation, by token and then oldest first. */
  priceObservations(): PriceObservation[];
  /**
   * Saves closed candles of a token's main pool. A candle already recorded is kept, and one with a
   * price that is not finite or below zero is dropped.
   */
  recordCandles(
    address: string,
    timeframe: CandleTimeframe,
    pool: string,
    candles: readonly CandleQuote[],
  ): void;
  /** A token's candles of one length that open at `from` (Unix seconds) or later, oldest first. */
  candles(address: string, timeframe: CandleTimeframe, from?: number): StoredCandle[];
  /** One token's price observations from run `fromRunId` on, oldest first. */
  tokenPrices(address: string, fromRunId?: number): PriceObservation[];
  /** Grade counts of the last `runs` runs, never before run `fromRunId`, oldest first. */
  gradeMix(runs: number, fromRunId?: number): GradeMix[];
  /** First ratings and grade changes, newest first. */
  ratingActions(limit?: number): RatingAction[];
  /** Saves logos of tokens that have no metadata yet; full metadata comes with a rating. */
  recordLogos(logos: readonly { address: string; imageUrl: string | null }[]): void;
  /** Replaces every attestation with the ones a run just wrote. */
  replaceAttestations(runId: number, written: NewAttestations): void;
  attestations(): StoredAttestation[];
  getRun(id: number): RunRecord | undefined;
  latestRun(): RunRecord | undefined;
  /**
   * Changes whenever the data does: on a commit from another connection (the engine) and on a
   * data write through this one. Sessions and nicknames do not count, so signing in never
   * invalidates a read. Reads can be reused for as long as it stays the same.
   */
  writeVersion(): string;
  /** Saves a season's latest scores and state. A final result is never replaced. */
  saveLeagueSeason(season: LeagueSeasonRecord): void;
  /** The latest seasons, newest first. */
  leagueSeasons(limit?: number): LeagueSeasonRecord[];
  leagueSeason(id: number): LeagueSeasonRecord | undefined;
  /** Forgets a season, for example one of a program the league no longer runs on. */
  deleteLeagueSeason(id: number): void;
  /** One kind of program account, as apps/chain last saw it. */
  chainAccounts(kind: ChainAccountKind): ChainAccount[];
  /** When the last complete apps/chain snapshot started, in milliseconds: the index holds every
   * account that existed then. Undefined before the first snapshot. */
  chainSyncedAt(): number | undefined;
  /** A wallet's nickname; undefined without one. */
  nickname(address: string): string | undefined;
  /** Sets a wallet's nickname. False when another wallet holds it or a look-alike of it. */
  setNickname(address: string, nickname: string, now: number): boolean;
  /** Keeps a sign-in session by its token's SHA-256, and drops expired ones. Times in seconds. */
  saveSession(tokenSha256: string, address: string, expiresAt: number, now: number): void;
  /** The wallet a session belongs to, while it has not expired. */
  sessionAddress(tokenSha256: string, now: number): string | undefined;
  deleteSession(tokenSha256: string): void;
  close(): void;
}

const LOOK_ALIKES: Record<string, string> = { '0': 'o', '1': 'l', i: 'l' };

/**
 * What makes two nicknames the same: case, underscores and the look-alikes 0/o and 1/i/l are
 * ignored, so "N0tch_X" matches "notchx".
 */
export function nicknameKey(nickname: string): string {
  return nickname
    .toLowerCase()
    .replaceAll('_', '')
    .replaceAll(/[01i]/g, (character) => LOOK_ALIKES[character] ?? character);
}

/** SQLITE_CONSTRAINT_UNIQUE, as node:sqlite reports it. */
const isUniqueViolation = (error: unknown) =>
  error instanceof Error && 'errcode' in error && error.errcode === 2067;

/** Opens (and if needed creates) the database. Use `:memory:` in tests. */
export function openStore(path: string): Store {
  const database = new DatabaseSync(path);
  database.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  database.exec(SCHEMA);
  const observeRatedPrices = database.prepare(OBSERVE_RATED_PRICES);
  // Backfills databases created before price observations existed.
  observeRatedPrices.run(0);

  /** Data writes through this connection; see writeVersion. */
  let dataWrites = 0;
  const insertRun = database.prepare(
    `INSERT INTO runs (started_at, as_of, methodology, token_count, payload, payload_sha256)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const upsertToken = database.prepare(
    `INSERT INTO tokens (address, name, symbol) VALUES (?, ?, ?)
     ON CONFLICT (address) DO UPDATE SET name = excluded.name, symbol = excluded.symbol`,
  );
  const upsertMetadata = database.prepare(
    `INSERT INTO token_metadata (token_address, metadata_json) VALUES (?, ?)
     ON CONFLICT (token_address) DO UPDATE SET metadata_json = excluded.metadata_json`,
  );
  const insertRating = database.prepare(
    `INSERT INTO ratings (run_id, token_address, as_of, grade, score, rating_json, market_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );

  return {
    saveRun(run) {
      dataWrites += 1;
      database.exec('BEGIN');
      try {
        const { lastInsertRowid } = insertRun.run(
          run.startedAt,
          run.asOf,
          run.methodology,
          run.entries.length,
          run.payload,
          run.payloadSha256,
        );
        const runId = Number(lastInsertRowid);
        for (const { token, rating, market, metadata } of run.entries) {
          upsertToken.run(token.address, token.name, token.symbol);
          if (metadata !== undefined) {
            upsertMetadata.run(token.address, JSON.stringify(metadata));
          }
          insertRating.run(
            runId,
            token.address,
            run.asOf,
            rating.grade,
            rating.score,
            JSON.stringify(rating),
            JSON.stringify(market),
          );
        }
        observeRatedPrices.run(runId);
        database.exec('COMMIT');
        return runId;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },

    recordCommitment(runId, { signature, cluster, committedAt }) {
      dataWrites += 1;
      database
        .prepare(
          'UPDATE runs SET commit_signature = ?, commit_cluster = ?, committed_at = ? WHERE id = ?',
        )
        .run(signature, cluster, committedAt, runId);
    },

    latestRatings() {
      return database
        .prepare(
          'SELECT * FROM ratings_with_previous WHERE run_id = (SELECT MAX(id) FROM runs) ORDER BY score DESC',
        )
        .all()
        .map((row) => toRatedToken(row));
    },

    tokenHistory(address, limit = 100) {
      return database
        .prepare(
          `SELECT * FROM ratings_with_previous WHERE token_address = ?
           ORDER BY as_of DESC, id DESC LIMIT ?`,
        )
        .all(address, limit)
        .map((row) => toRatedToken(row));
    },

    initialRatings(fromRunId = 1) {
      return database
        .prepare(
          `SELECT * FROM (
             SELECT *, ROW_NUMBER() OVER (PARTITION BY token_address ORDER BY as_of, id) AS position
             FROM ratings_with_previous WHERE run_id >= ?
           ) WHERE position = 1 ORDER BY as_of, id`,
        )
        .all(fromRunId)
        .map((row) => toRatedToken(row));
    },

    ratedAddresses() {
      return database
        .prepare('SELECT address FROM tokens ORDER BY address')
        .all()
        .map((row) => text(row, 'address'));
    },

    recordPrices(runId, observedAt, quotes) {
      dataWrites += 1;
      const insert = database.prepare(
        `INSERT OR IGNORE INTO price_observations (token_address, run_id, observed_at, price_usd)
         VALUES (?, ?, ?, ?)`,
      );
      database.exec('BEGIN');
      try {
        for (const { address, priceUsd } of quotes) {
          // Zero is kept: the provider reports a total loss, and the record must show it.
          if (Number.isFinite(priceUsd) && priceUsd >= 0) {
            insert.run(address, runId, observedAt, priceUsd);
          }
        }
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },

    recordCandles(address, timeframe, pool, candles) {
      dataWrites += 1;
      const insert = database.prepare(
        `INSERT OR IGNORE INTO candles
           (token_address, timeframe, start_at, pool_address, open, high, low, close, volume_usd)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      database.exec('BEGIN');
      try {
        for (const { timestamp, open, high, low, close, volume } of candles) {
          const prices = [open, high, low, close];
          if (
            Number.isSafeInteger(timestamp) &&
            prices.every((price) => Number.isFinite(price) && price >= 0) &&
            Number.isFinite(volume)
          ) {
            insert.run(address, timeframe, timestamp, pool, open, high, low, close, volume);
          }
        }
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },

    candles(address, timeframe, from = 0) {
      return database
        .prepare(
          'SELECT * FROM candles WHERE token_address = ? AND timeframe = ? AND start_at >= ? ORDER BY start_at',
        )
        .all(address, timeframe, from)
        .map((row) => ({
          startAt: Number(row.start_at),
          open: Number(row.open),
          high: Number(row.high),
          low: Number(row.low),
          close: Number(row.close),
          volumeUsd: Number(row.volume_usd),
          pool: text(row, 'pool_address'),
        }));
    },

    recordLogos(logos) {
      dataWrites += 1;
      const insert = database.prepare(
        `INSERT OR IGNORE INTO token_metadata (token_address, metadata_json)
         SELECT address, ? FROM tokens WHERE address = ?`,
      );
      for (const { address, imageUrl } of logos) {
        if (imageUrl !== null) {
          insert.run(JSON.stringify(logoOnly(imageUrl)), address);
        }
      }
    },

    replaceAttestations(runId, { cluster, credential, schema, attested }) {
      dataWrites += 1;
      const insert = database.prepare(
        `INSERT INTO attestations
         (token_address, attestation_address, run_id, signature, cluster, credential, schema_address)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      database.exec('BEGIN');
      try {
        database.exec('DELETE FROM attestations');
        for (const { tokenAddress, address, signature } of attested) {
          insert.run(tokenAddress, address, runId, signature, cluster, credential, schema);
        }
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },

    attestations() {
      return database
        .prepare('SELECT * FROM attestations ORDER BY token_address')
        .all()
        .map((row) => ({
          tokenAddress: text(row, 'token_address'),
          address: text(row, 'attestation_address'),
          runId: Number(row.run_id),
          signature: text(row, 'signature'),
          cluster: text(row, 'cluster'),
          credential: text(row, 'credential'),
          schema: text(row, 'schema_address'),
        }));
    },

    priceObservations() {
      return database
        .prepare('SELECT * FROM price_observations ORDER BY token_address, run_id')
        .all()
        .map((row) => ({
          address: text(row, 'token_address'),
          runId: Number(row.run_id),
          observedAt: text(row, 'observed_at'),
          priceUsd: Number(row.price_usd),
        }));
    },

    tokenPrices(address, fromRunId = 1) {
      return database
        .prepare(
          'SELECT * FROM price_observations WHERE token_address = ? AND run_id >= ? ORDER BY run_id',
        )
        .all(address, fromRunId)
        .map((row) => ({
          address: text(row, 'token_address'),
          runId: Number(row.run_id),
          observedAt: text(row, 'observed_at'),
          priceUsd: Number(row.price_usd),
        }));
    },

    gradeMix(runs, fromRunId = 1) {
      return database
        .prepare(
          `SELECT run_id, as_of, json_group_object(grade, count) AS counts FROM (
             SELECT r.run_id, runs.as_of, r.grade, COUNT(*) AS count
             FROM ratings r JOIN runs ON runs.id = r.run_id
             WHERE r.run_id > (SELECT MAX(id) FROM runs) - ? AND r.run_id >= ?
             GROUP BY r.run_id, r.grade
           ) GROUP BY run_id ORDER BY run_id`,
        )
        .all(runs, fromRunId)
        .map((row) => ({
          runId: Number(row.run_id),
          asOf: text(row, 'as_of'),
          counts: JSON.parse(text(row, 'counts')) as GradeMix['counts'],
        }));
    },

    ratingActions(limit = 50) {
      return database
        .prepare(
          `SELECT * FROM ratings_with_previous
           WHERE previous_grade IS NULL OR previous_grade <> grade
           ORDER BY as_of DESC, id DESC LIMIT ?`,
        )
        .all(limit)
        .map((row) => toRatingAction(row));
    },

    getRun(id) {
      const row = database.prepare('SELECT * FROM runs WHERE id = ?').get(id);
      return row === undefined ? undefined : toRunRecord(row);
    },

    latestRun() {
      const row = database.prepare('SELECT * FROM runs ORDER BY id DESC LIMIT 1').get();
      return row === undefined ? undefined : toRunRecord(row);
    },

    writeVersion() {
      const row = database
        .prepare('SELECT (SELECT data_version FROM pragma_data_version) AS version')
        .get();
      return `${String(row?.version)}:${String(dataWrites)}`;
    },

    saveLeagueSeason(season) {
      dataWrites += 1;
      database
        .prepare(
          `INSERT INTO league_seasons (id, address, status, entry_fee, starts_at, ends_at, fee_bps,
             entrants, pot, winner, result, result_sha256, final, signature, scored_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET status = excluded.status, entrants = excluded.entrants,
             pot = excluded.pot, winner = excluded.winner, scored_at = excluded.scored_at,
             result = iif(final, result, excluded.result),
             result_sha256 = iif(final, result_sha256, excluded.result_sha256),
             signature = iif(final, signature, excluded.signature),
             final = final OR excluded.final`,
        )
        .run(
          season.id,
          season.address,
          season.status,
          season.entryFee,
          season.startsAt,
          season.endsAt,
          season.feeBps,
          season.entrants,
          season.pot,
          season.winner,
          season.result,
          season.resultSha256,
          season.final ? 1 : 0,
          season.signature,
          season.scoredAt,
        );
    },

    leagueSeasons(limit = 20) {
      return database
        .prepare('SELECT * FROM league_seasons ORDER BY id DESC LIMIT ?')
        .all(limit)
        .map((row) => toLeagueSeason(row));
    },

    leagueSeason(id) {
      const row = database.prepare('SELECT * FROM league_seasons WHERE id = ?').get(id);
      return row === undefined ? undefined : toLeagueSeason(row);
    },

    deleteLeagueSeason(id) {
      dataWrites += 1;
      database.prepare('DELETE FROM league_seasons WHERE id = ?').run(id);
    },

    chainAccounts(kind) {
      const rows = database
        .prepare('SELECT address, data FROM chain_accounts WHERE kind = ?')
        .all(kind) as { address: string; data: Uint8Array }[];
      return rows.map(({ address, data }) => ({ address, data }));
    },

    chainSyncedAt() {
      const row = database.prepare('SELECT synced_at FROM chain_sync').get() as
        { synced_at: number } | undefined;
      return row?.synced_at;
    },

    nickname(address) {
      const row = database.prepare('SELECT nickname FROM profiles WHERE address = ?').get(address);
      return row === undefined ? undefined : text(row, 'nickname');
    },

    setNickname(address, nickname, now) {
      try {
        database
          .prepare(
            `INSERT INTO profiles (address, nickname, nickname_key, updated_at) VALUES (?, ?, ?, ?)
             ON CONFLICT (address) DO UPDATE SET nickname = excluded.nickname,
               nickname_key = excluded.nickname_key, updated_at = excluded.updated_at`,
          )
          .run(address, nickname, nicknameKey(nickname), now);
        return true;
      } catch (error) {
        if (isUniqueViolation(error)) {
          return false;
        }
        throw error;
      }
    },

    saveSession(tokenSha256, address, expiresAt, now) {
      database.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
      database
        .prepare('INSERT INTO sessions (token_sha256, address, expires_at) VALUES (?, ?, ?)')
        .run(tokenSha256, address, expiresAt);
    },

    sessionAddress(tokenSha256, now) {
      const row = database
        .prepare('SELECT address FROM sessions WHERE token_sha256 = ? AND expires_at > ?')
        .get(tokenSha256, now);
      return row === undefined ? undefined : text(row, 'address');
    },

    deleteSession(tokenSha256) {
      database.prepare('DELETE FROM sessions WHERE token_sha256 = ?').run(tokenSha256);
    },

    close() {
      database.close();
    },
  };
}
