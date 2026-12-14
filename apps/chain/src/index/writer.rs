//! The Carbon processors: every decoded account goes into the store, every closed one out.

use std::sync::{
    Arc,
    atomic::{AtomicU64, Ordering},
};

use carbon_core::{
    account::AccountProcessorInputType, datasource::AccountDeletion, error::CarbonResult,
    processor::Processor,
};
use carbon_notchx_league_decoder::accounts::NotchxLeagueAccount;
use carbon_notchx_receipts_decoder::accounts::NotchxReceiptsAccount;

use super::store::{Account, Store};

/// The account type, as the store's `kind` column names it.
pub trait Kind {
    fn kind(&self) -> &'static str;
}

impl Kind for NotchxLeagueAccount {
    fn kind(&self) -> &'static str {
        match self {
            Self::Bet(_) => "bet",
            Self::Config(_) => "config",
            Self::Entry(_) => "entry",
            Self::Season(_) => "season",
        }
    }
}

impl Kind for NotchxReceiptsAccount {
    fn kind(&self) -> &'static str {
        match self {
            Self::Receipt(_) => "receipt",
        }
    }
}

/// Saves what both pipelines decode; cheap to clone, one store behind it.
#[derive(Clone)]
pub struct Writer {
    store: Arc<Store>,
    /// Failed saves and removals so far. Carbon logs a failed processor and carries on, so a
    /// snapshot compares this before and after to know whether it saved everything it read.
    failures: Arc<AtomicU64>,
}

impl Writer {
    pub fn new(store: Arc<Store>) -> Self {
        Self {
            store,
            failures: Arc::default(),
        }
    }

    pub fn store(&self) -> &Store {
        &self.store
    }

    pub fn failures(&self) -> u64 {
        self.failures.load(Ordering::Relaxed)
    }

    fn check(&self, result: rusqlite::Result<()>) -> CarbonResult<()> {
        result.map_err(|error| {
            self.failures.fetch_add(1, Ordering::Relaxed);
            carbon_core::error::Error::Custom(format!("SQLite: {error}"))
        })
    }
}

impl<T: Kind + Sync> Processor<AccountProcessorInputType<'_, T>> for Writer {
    async fn process(&mut self, input: &AccountProcessorInputType<'_, T>) -> CarbonResult<()> {
        self.check(self.store.save(&Account {
            address: input.metadata.pubkey.to_string(),
            program: input.decoded_account.owner.to_string(),
            kind: input.decoded_account.data.kind(),
            data: &input.raw_account.data,
            slot: input.metadata.slot,
        }))
    }
}

impl Processor<AccountDeletion> for Writer {
    async fn process(&mut self, deletion: &AccountDeletion) -> CarbonResult<()> {
        self.check(
            self.store
                .remove(&deletion.pubkey.to_string(), deletion.slot),
        )
    }
}
