//! Configuration from the environment.

use std::time::Duration;

use carbon_core::error::{CarbonResult, Error};

pub struct Config {
    /// The SQLite database the API, the indexer and the web read.
    pub database_path: String,
    pub rpc_url: String,
    pub ws_url: String,
    /// How often both programs are read in full.
    pub snapshot_every: Duration,
}

impl Config {
    pub fn from_env() -> CarbonResult<Self> {
        Self::from_vars(|name| std::env::var(name).ok())
    }

    fn from_vars(var: impl Fn(&str) -> Option<String>) -> CarbonResult<Self> {
        let var = |name: &str| var(name).filter(|value| !value.is_empty());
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

#[cfg(test)]
mod tests {
    use super::*;

    fn config(vars: &[(&str, &str)]) -> CarbonResult<Config> {
        Config::from_vars(|name| {
            vars.iter()
                .find(|(key, _)| *key == name)
                .map(|(_, value)| (*value).to_string())
        })
    }

    #[test]
    fn defaults_to_devnet_every_five_minutes() {
        let config = config(&[("DATABASE_PATH", "/data/notchx.db")]).unwrap();
        assert_eq!(config.rpc_url, "https://api.devnet.solana.com");
        assert_eq!(config.ws_url, "wss://api.devnet.solana.com");
        assert_eq!(config.snapshot_every, Duration::from_secs(300));
    }

    #[test]
    fn needs_a_database_and_a_sane_interval() {
        assert!(config(&[]).is_err());
        for minutes in ["0", "61", "five"] {
            let vars = [("DATABASE_PATH", "x"), ("CHAIN_SNAPSHOT_MINUTES", minutes)];
            assert!(config(&vars).is_err(), "{minutes}");
        }
    }
}
