//! Indexes the NotchX programs' accounts into the shared SQLite database with Carbon.
//!
//! A `getProgramAccounts` snapshot of both programs runs at start and every few minutes, and a
//! live `programSubscribe` stream keeps the table current in between. The stream never reports
//! a close: Anchor hands a closed account to the System Program, so it leaves the program's
//! subscription silently. After each complete snapshot the accounts it didn't see are
//! forgotten, so a close shows within one snapshot.

mod config;
mod index;
mod shutdown;
mod sync;

use std::sync::Arc;

use carbon_core::error::{CarbonResult, Error};
use tokio_util::sync::CancellationToken;

use crate::{
    config::Config,
    index::{Store, Writer},
};

#[tokio::main]
async fn main() -> CarbonResult<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();
    let config = Config::from_env()?;
    let store = Store::open(&config.database_path)
        .map_err(|error| Error::Custom(format!("Could not open the database: {error}")))?;
    let writer = Writer::new(Arc::new(store));
    let [league, receipts] = sync::programs();
    log::info!("Indexing {league} and {receipts} from {}", config.rpc_url);

    let stop = CancellationToken::new();
    let result = tokio::try_join!(
        sync::live(&config, writer.clone(), stop.clone()),
        sync::snapshots(&config, writer, stop.clone()),
        shutdown::on_terminate(stop.clone()),
    );
    // The stream gives up after repeated failures: stop everything and let the supervisor
    // restart the service.
    stop.cancel();
    result.map(|_| ())
}
