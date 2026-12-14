//! Graceful shutdown. Carbon's pipelines cancel the shared token on Ctrl-C themselves.

use carbon_core::error::{CarbonResult, Error};
use tokio::signal::unix::{SignalKind, signal};
use tokio_util::sync::CancellationToken;

/// Cancels `stop` on SIGTERM, which `docker stop` sends; returns once `stop` is cancelled.
pub async fn on_terminate(stop: CancellationToken) -> CarbonResult<()> {
    let mut terminate =
        signal(SignalKind::terminate()).map_err(|error| Error::Custom(error.to_string()))?;
    tokio::select! {
        _ = terminate.recv() => stop.cancel(),
        () = stop.cancelled() => {}
    }
    Ok(())
}
