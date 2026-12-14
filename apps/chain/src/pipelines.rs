//! The two Carbon pipelines: a live stream of every change, and periodic full snapshots.

use std::sync::Arc;

use carbon_core::{
    error::CarbonResult,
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

use crate::{config::Config, store::now_ms, writer::Writer};

/// Base64, so accounts over 128 bytes arrive whole, at the confirmed commitment.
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

/// A pipeline decoding both programs' accounts into the store; `stop` cancels it.
fn pipeline(writer: &Writer, stop: &CancellationToken) -> PipelineBuilder {
    Pipeline::builder()
        .account(NotchxLeagueDecoder, writer.clone())
        .account(NotchxReceiptsDecoder, writer.clone())
        .metrics(Arc::new(LogMetrics::new()))
        .datasource_cancellation_token(stop.clone())
}

/// Streams every change to either program's accounts until stopped.
pub async fn live(config: &Config, writer: Writer, stop: CancellationToken) -> CarbonResult<()> {
    let subscribe = |program| {
        RpcProgramSubscribe::new(
            config.ws_url.clone(),
            Filters::new(program, Some(accounts_config())),
        )
    };
    pipeline(&writer, &stop)
        .datasource(subscribe(LEAGUE))
        .datasource(subscribe(RECEIPTS))
        // Datasources that report closes, such as Yellowstone gRPC, remove them at once; over
        // plain RPC the next snapshot does.
        .account_deletions(writer.clone())
        .build()?
        .run()
        .await
}

/// Reads both programs in full, now and every `snapshot_every`, until stopped. After each
/// complete snapshot the store forgets the accounts it didn't see.
pub async fn snapshots(
    config: &Config,
    writer: Writer,
    stop: CancellationToken,
) -> CarbonResult<()> {
    let snapshot = |program| {
        GpaDatasource::new_with_config(config.rpc_url.clone(), program, accounts_config())
    };
    while !stop.is_cancelled() {
        let started_at = now_ms();
        let result = pipeline(&writer, &stop)
            .datasource(snapshot(LEAGUE))
            .datasource(snapshot(RECEIPTS))
            .build()?
            .run()
            .await;
        match result {
            // A snapshot cut short by a shutdown is incomplete: it must not forget anything.
            Ok(()) if !stop.is_cancelled() => match writer.store().finish_snapshot(started_at) {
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

/// The programs this service indexes, for the startup log.
pub fn programs() -> [solana_pubkey::Pubkey; 2] {
    [LEAGUE, RECEIPTS]
}
