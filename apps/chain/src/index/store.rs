//! The `chain_accounts` table in the shared SQLite database: the latest data of every NotchX
//! program account, as the TypeScript store reads it (`packages/store`, same schema).

use std::{
    path::Path,
    sync::Mutex,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use rusqlite::{Connection, params};

/// Kept in step with `CHAIN_SCHEMA` in `packages/store/src/store.ts`.
const SCHEMA: &str = "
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
";

/// One account, as a processor saw it.
pub struct Account<'a> {
    pub address: String,
    pub program: String,
    pub kind: &'static str,
    pub data: &'a [u8],
    pub slot: u64,
}

pub struct Store(Mutex<Connection>);

impl Store {
    pub fn open(path: impl AsRef<Path>) -> rusqlite::Result<Self> {
        let connection = Connection::open(path)?;
        connection.busy_timeout(Duration::from_secs(5))?;
        connection.execute_batch("PRAGMA journal_mode = WAL;")?;
        connection.execute_batch(SCHEMA)?;
        Ok(Self(Mutex::new(connection)))
    }

    fn connection(&self) -> std::sync::MutexGuard<'_, Connection> {
        // A panic while holding the lock leaves the connection usable: SQLite rolls back.
        self.0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    /// Saves the account's data unless a newer slot of it is already saved, and marks it seen
    /// either way: a snapshot can return an account at an older slot than the stream already
    /// saved, and it still saw the account.
    pub fn save(&self, account: &Account) -> rusqlite::Result<()> {
        self.connection().execute(
            "INSERT INTO chain_accounts (address, program, kind, data, slot, seen_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT (address) DO UPDATE SET
               program = iif(excluded.slot >= slot, excluded.program, program),
               kind = iif(excluded.slot >= slot, excluded.kind, kind),
               data = iif(excluded.slot >= slot, excluded.data, data),
               slot = max(excluded.slot, slot),
               seen_at = excluded.seen_at",
            params![
                account.address,
                account.program,
                account.kind,
                account.data,
                slot_value(account.slot),
                now_ms()
            ],
        )?;
        Ok(())
    }

    /// Forgets an account that closed, unless a newer slot of it is saved.
    pub fn remove(&self, address: &str, slot: u64) -> rusqlite::Result<()> {
        self.connection().execute(
            "DELETE FROM chain_accounts WHERE address = ?1 AND slot <= ?2",
            params![address, slot_value(slot)],
        )?;
        Ok(())
    }

    /// After a full snapshot that started at `started_at` and saved every account it read:
    /// forgets every account it didn't see, which closed while nothing watched, and records
    /// `started_at` as the point the index is complete from.
    pub fn finish_snapshot(&self, started_at: i64) -> rusqlite::Result<usize> {
        let mut connection = self.connection();
        let transaction = connection.transaction()?;
        let removed = transaction.execute(
            "DELETE FROM chain_accounts WHERE seen_at < ?1",
            params![started_at],
        )?;
        transaction.execute(
            "INSERT INTO chain_sync (id, synced_at) VALUES (1, ?1)
             ON CONFLICT (id) DO UPDATE SET synced_at = excluded.synced_at",
            params![started_at],
        )?;
        transaction.commit()?;
        Ok(removed)
    }
}

/// Milliseconds since the epoch.
pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| {
            i64::try_from(elapsed.as_millis()).unwrap_or(i64::MAX)
        })
}

/// SQLite integers are signed; a slot never comes near `i64::MAX`.
fn slot_value(slot: u64) -> i64 {
    i64::try_from(slot).unwrap_or(i64::MAX)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn account(address: &str, data: &'static [u8], slot: u64) -> Account<'static> {
        Account {
            address: address.into(),
            program: "program".into(),
            kind: "season",
            data,
            slot,
        }
    }

    fn rows(store: &Store) -> Vec<(String, Vec<u8>, i64)> {
        let connection = store.connection();
        let mut statement = connection
            .prepare("SELECT address, data, slot FROM chain_accounts ORDER BY address")
            .unwrap();
        statement
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
            .unwrap()
            .map(Result::unwrap)
            .collect()
    }

    #[test]
    fn keeps_the_newest_slot_of_each_account() {
        let store = Store::open(":memory:").unwrap();
        store.save(&account("a", b"new", 20)).unwrap();
        store.save(&account("a", b"old", 10)).unwrap();
        assert_eq!(rows(&store), [("a".into(), b"new".to_vec(), 20)]);

        store.remove("a", 15).unwrap();
        assert_eq!(
            rows(&store).len(),
            1,
            "a close older than the saved data is stale"
        );
        store.remove("a", 30).unwrap();
        assert!(rows(&store).is_empty());
    }

    #[test]
    fn a_snapshot_forgets_the_accounts_it_did_not_see() {
        let store = Store::open(":memory:").unwrap();
        store.save(&account("closed", b"x", 1)).unwrap();
        std::thread::sleep(Duration::from_millis(5));
        let started_at = now_ms();
        store.save(&account("open", b"y", 2)).unwrap();

        assert_eq!(store.finish_snapshot(started_at).unwrap(), 1);
        assert_eq!(rows(&store), [("open".into(), b"y".to_vec(), 2)]);
        let synced: i64 = store
            .connection()
            .query_row("SELECT synced_at FROM chain_sync", [], |row| row.get(0))
            .unwrap();
        assert_eq!(
            synced, started_at,
            "the index is complete from the snapshot's start"
        );
    }

    #[test]
    fn a_snapshot_keeps_an_account_it_saw_at_an_older_slot_than_the_stream() {
        let store = Store::open(":memory:").unwrap();
        store.save(&account("live", b"new", 20)).unwrap();
        std::thread::sleep(Duration::from_millis(5));
        let started_at = now_ms();
        // A lagging node answers the snapshot at slot 10, after the stream saved slot 20.
        store.save(&account("live", b"old", 10)).unwrap();

        assert_eq!(store.finish_snapshot(started_at).unwrap(), 0);
        assert_eq!(rows(&store), [("live".into(), b"new".to_vec(), 20)]);
    }
}
