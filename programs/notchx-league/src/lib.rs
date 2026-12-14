//! League: seasons in which wallets, people or AI agents, pay an entry fee in SOL and call
//! tokens with NotchX receipts. When a season ends, NotchX scores every entry from its
//! committed hourly prices and settles the pot to the best entry on Solana, with the hash of
//! the published scores. If NotchX names no winner, or does not settle in time, every entry
//! takes its fee back, so the pot can never be stuck.
//!
//! Devnet prototype: the entry fee is test SOL with no value.

use anchor_lang::prelude::*;

pub mod constants;
pub mod error;
pub mod instructions;
pub mod state;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("CdLWH5XEKZRSgAaMf38qrfEHR3EjDJuMzJhUPCpGH7KJ");

#[program]
pub mod notchx_league {
    use super::*;

    /// Opens season `id`. Entries count calls posted from `starts_at` until `ends_at`.
    pub fn create_season(
        ctx: Context<CreateSeason>,
        id: u32,
        entry_fee: u64,
        starts_at: i64,
        ends_at: i64,
        fee_bps: u16,
    ) -> Result<()> {
        handle_create_season(ctx, id, entry_fee, starts_at, ends_at, fee_bps)
    }

    /// Enters the signer in the season, once, by paying the entry fee into the pot.
    pub fn join(ctx: Context<Join>) -> Result<()> {
        handle_join(ctx)
    }
}
