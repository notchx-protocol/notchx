//! Keeps the index in step with the chain through two Carbon pipelines: a live stream of every
//! change, and periodic full snapshots.

mod live;
mod snapshot;

pub use live::live;
pub use snapshot::snapshots;

use std::sync::Arc;

use carbon_core::pipeline::{Pipeline, PipelineBuilder};
use carbon_log_metrics::LogMetrics;
use carbon_notchx_league_decoder::{NotchxLeagueDecoder, PROGRAM_ID as LEAGUE};
use carbon_notchx_receipts_decoder::{NotchxReceiptsDecoder, PROGRAM_ID as RECEIPTS};
use solana_account_decoder_client_types::UiAccountEncoding;
use solana_client::rpc_config::{RpcAccountInfoConfig, RpcProgramAccountsConfig};
use solana_commitment_config::CommitmentConfig;
use tokio_util::sync::CancellationToken;

use crate::index::Writer;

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

/// The programs this service indexes, for the startup log.
pub fn programs() -> [solana_pubkey::Pubkey; 2] {
    [LEAGUE, RECEIPTS]
}
