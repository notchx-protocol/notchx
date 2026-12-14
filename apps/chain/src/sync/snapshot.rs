//! Periodic full reads of both programs, which also catch the closes the stream never reports.

use carbon_core::error::CarbonResult;
use carbon_notchx_league_decoder::PROGRAM_ID as LEAGUE;
use carbon_notchx_receipts_decoder::PROGRAM_ID as RECEIPTS;
use carbon_rpc_gpa_datasource::GpaDatasource;
use tokio_util::sync::CancellationToken;

use super::{accounts_config, pipeline};
use crate::{
    config::Config,
    index::{Writer, now_ms},
};

/// Reads both programs in full, now and every `snapshot_every`, until stopped. After each
/// complete snapshot, one that read both programs and saved every account, the store forgets
/// the accounts it didn't see.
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
        let failures = writer.failures();
        let result = pipeline(&writer, &stop)
            .datasource(snapshot(LEAGUE))
            .datasource(snapshot(RECEIPTS))
            .build()?
            .run()
            .await;
        match result {
            // A snapshot cut short by a shutdown is incomplete: it must not forget anything.
            Ok(()) if stop.is_cancelled() => {}
            // So is one that could not save everything it read.
            Ok(()) if writer.failures() != failures => {
                log::warn!("Snapshot could not save every account; the next one tries again");
            }
            Ok(()) => match writer.store().finish_snapshot(started_at) {
                Ok(removed) => log::info!("Snapshot complete; {removed} closed accounts forgotten"),
                Err(error) => log::error!("Could not finish the snapshot: {error}"),
            },
            Err(error) => log::warn!("Snapshot failed; the next one tries again: {error:?}"),
        }
        tokio::select! {
            () = tokio::time::sleep(config.snapshot_every) => {}
            () = stop.cancelled() => {}
        }
    }
    Ok(())
}
