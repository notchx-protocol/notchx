//! Indexes the NotchX programs' accounts into the shared SQLite database with Carbon.
//!
//! A `getProgramAccounts` snapshot of both programs runs at start and every few minutes, and a
//! live `programSubscribe` stream keeps the table current in between. After each complete
//! snapshot the accounts it didn't see are forgotten, which covers closes the stream missed.

mod store;
mod writer;

use std::{sync::Arc, time::Duration};

use carbon_core::{
    error::{CarbonResult, Error},
    pipeline::{Pipeline, PipelineBuilder},
};
use carbon_log_metrics::LogMetrics;
use carbon_notchx_league_decoder::{NotchxLeagueDecoder, PROGRAM_ID as LEAGUE};
use carbon_notchx_receipts_decoder::{NotchxReceiptsDecoder, PROGRAM_ID as RECEIPTS};
use carbon_rpc_gpa_datasource::GpaDatasource;
use carbon_rpc_program_subscribe_datasource::{Filters, RpcProgramSubscribe};
use solana_account_decoder_client_types::UiAccountEncoding;
use solana_client::rpc_config::{RpcAccountInfoConfig, RpcProgramAccountsConfig};
use solana_commitment_config::CommitmentConfig;
use tokio_util::sync::CancellationToken;

use crate::{
    store::{Store, now_ms},
    writer::Writer,
};

struct Config {
    database_path: String,
    rpc_url: String,
    ws_url: String,
    snapshot_every: Duration,
}

impl Config {
    fn from_env() -> CarbonResult<Self> {
        let var = |name: &str| std::env::var(name).ok().filter(|value| !value.is_empty());
        let database_path =
            var("DATABASE_PATH").ok_or_else(|| Error::Custom("Set DATABASE_PATH".into()))?;
        let rpc_url = var("SOLANA_RPC_URL").unwrap_or("https://api.devnet.solana.com".into());
        let ws_url = var("SOLANA_WS_URL").unwrap_or_else(|| rpc_url.replacen("http", "ws", 1));
        let minutes = var("CHAIN_SNAPSHOT_MINUTES").map_or(Ok(5), |value| value.parse::<u64>());
        match minutes {
            Ok(minutes @ 1..=60) => Ok(Self {
                database_path,
                rpc_url,
                ws_url,
                snapshot_every: Duration::from_secs(minutes * 60),
            }),
            _ => Err(Error::Custom(
                "CHAIN_SNAPSHOT_MINUTES must be 1 to 60".into(),
            )),
        }
    }
}

/// Both programs' decoders, writing to the store.
fn with_decoders(
    builder: PipelineBuilder,
    writer: &Writer,
    stop: &CancellationToken,
) -> PipelineBuilder {
    builder
        .account(NotchxLeagueDecoder, writer.clone())
        .account(NotchxReceiptsDecoder, writer.clone())
        .metrics(Arc::new(LogMetrics::new()))
        .datasource_cancellation_token(stop.clone())
}

fn accounts_config() -> RpcProgramAccountsConfig {
    RpcProgramAccountsConfig {
        account_config: RpcAccountInfoConfig {
            encoding: Some(UiAccountEncoding::Base64),
            commitment: Some(CommitmentConfig::confirmed()),
            ..RpcAccountInfoConfig::default()
        },
        ..RpcProgramAccountsConfig::default()
    }
}

/// Streams every change to either program's accounts until stopped.
async fn live(config: &Config, writer: Writer, stop: CancellationToken) -> CarbonResult<()> {
    let subscribe = |program| {
        RpcProgramSubscribe::new(
            config.ws_url.clone(),
            Filters::new(program, Some(accounts_config())),
        )
    };
    with_decoders(Pipeline::builder(), &writer, &stop)
        .datasource(subscribe(LEAGUE))
        .datasource(subscribe(RECEIPTS))
        .account_deletions(writer.clone())
        .build()?
        .run()
        .await
}

/// Reads both programs in full, now and every `snapshot_every`, until stopped.
async fn snapshots(config: &Config, writer: Writer, stop: CancellationToken) -> CarbonResult<()> {
    while !stop.is_cancelled() {
        let started_at = now_ms();
        let snapshot = |program| {
            GpaDatasource::new_with_config(config.rpc_url.clone(), program, accounts_config())
        };
        let result = with_decoders(Pipeline::builder(), &writer, &stop)
            .datasource(snapshot(LEAGUE))
            .datasource(snapshot(RECEIPTS))
            .build()?
            .run()
            .await;
        match result {
            // A snapshot cut short by a shutdown is incomplete: it must not forget anything.
            Ok(()) if !stop.is_cancelled() => match writer.0.finish_snapshot(started_at) {
                Ok(removed) => log::info!("Snapshot complete; {removed} closed accounts forgotten"),
                Err(error) => log::error!("Could not finish the snapshot: {error}"),
            },
            Ok(()) => {}
            Err(error) => log::warn!("Snapshot failed; the next one tries again: {error:?}"),
        }
        tokio::select! {
            () = tokio::time::sleep(config.snapshot_every) => {}
            () = stop.cancelled() => {}
        }
    }
    Ok(())
}

/// Cancels `stop` on SIGTERM, which `docker stop` sends. Carbon's pipelines handle Ctrl-C.
async fn stop_on_terminate(stop: CancellationToken) -> CarbonResult<()> {
    let mut terminate = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        .map_err(|error| Error::Custom(error.to_string()))?;
    tokio::select! {
        _ = terminate.recv() => stop.cancel(),
        () = stop.cancelled() => {}
    }
    Ok(())
}

#[tokio::main]
async fn main() -> CarbonResult<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();
    let config = Config::from_env()?;
    let store = Store::open(&config.database_path)
        .map_err(|error| Error::Custom(format!("Could not open the database: {error}")))?;
    let writer = Writer(Arc::new(store));
    let stop = CancellationToken::new();
    log::info!("Indexing {LEAGUE} and {RECEIPTS} from {}", config.rpc_url);
    let result = tokio::try_join!(
        live(&config, writer.clone(), stop.clone()),
        snapshots(&config, writer, stop.clone()),
        stop_on_terminate(stop.clone()),
    );
    // The stream gives up after repeated failures: stop everything and let the supervisor restart.
    stop.cancel();
    result.map(|_| ())
}
