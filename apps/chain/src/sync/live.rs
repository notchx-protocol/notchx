//! The live stream of every change to either program's accounts.

use carbon_core::error::CarbonResult;
use carbon_notchx_league_decoder::PROGRAM_ID as LEAGUE;
use carbon_notchx_receipts_decoder::PROGRAM_ID as RECEIPTS;
use carbon_rpc_program_subscribe_datasource::{Filters, RpcProgramSubscribe};
use tokio_util::sync::CancellationToken;

use super::{accounts_config, pipeline};
use crate::{config::Config, index::Writer};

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
