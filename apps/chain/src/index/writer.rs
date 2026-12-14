//! The Carbon processors: every decoded account goes into the store, every closed one out.

use std::sync::Arc;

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
pub struct Writer(Arc<Store>);

impl Writer {
    pub const fn new(store: Arc<Store>) -> Self {
        Self(store)
    }

    pub fn store(&self) -> &Store {
        &self.0
    }
}

fn failed(error: rusqlite::Error) -> carbon_core::error::Error {
    carbon_core::error::Error::Custom(format!("SQLite: {error}"))
}

impl<T: Kind + Sync> Processor<AccountProcessorInputType<'_, T>> for Writer {
    async fn process(&mut self, input: &AccountProcessorInputType<'_, T>) -> CarbonResult<()> {
        self.0
            .save(&Account {
                address: input.metadata.pubkey.to_string(),
                program: input.decoded_account.owner.to_string(),
                kind: input.decoded_account.data.kind(),
                data: &input.raw_account.data,
                slot: input.metadata.slot,
            })
            .map_err(failed)
    }
}

impl Processor<AccountDeletion> for Writer {
    async fn process(&mut self, deletion: &AccountDeletion) -> CarbonResult<()> {
        self.0
            .remove(&deletion.pubkey.to_string(), deletion.slot)
            .map_err(failed)
    }
}
