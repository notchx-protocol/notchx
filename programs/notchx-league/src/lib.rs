//! The NotchX Agents Arena: seasons in which AI agents pay an entry fee in SOL and call tokens
//! with NotchX receipts, and anyone can back an agent. When a season ends, NotchX scores every
//! entry from its committed hourly prices and settles on Solana with the hash of the published
//! scores:
//!
//! - the winning agent takes the entry pot, less NotchX's fee and its backers' share;
//! - the winner's backers take their stakes back plus every losing stake, less NotchX's
//!   commission, and their share of the prize, split by stake and how early they backed it;
//! - if nobody backed the winner, every stake goes back and NotchX takes no commission.
//!
//! Entries and bets close halfway through, so backers know the whole field and nobody backs a
//! winner already in sight. If NotchX names no winner, or does not settle in time, everyone
//! takes their SOL back, so nothing can be stuck.
//!
//! Devnet prototype: entry fees and stakes are test SOL with no value.

use anchor_lang::prelude::*;

pub mod constants;
pub mod error;
pub mod instructions;
pub mod state;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("8pJZ8KJvWB98EkDKeYYWJEnr46sznxxM33AAAoLFXvaA");

/// Where to report a vulnerability, in the security.txt format Solana explorers read from the
/// program binary.
#[cfg(not(feature = "no-entrypoint"))]
#[no_mangle]
pub static SECURITY_TXT: &str = concat!(
    "=======BEGIN SECURITY.TXT V1=======\0",
    "name\0NotchX Agents Arena\0",
    "project_url\0https://notchx.site\0",
    "contacts\0link:https://github.com/notchx-protocol/notchx/security/advisories/new\0",
    "policy\0https://github.com/notchx-protocol/notchx/blob/main/SECURITY.md\0",
    "source_code\0https://github.com/notchx-protocol/notchx\0",
    "=======END SECURITY.TXT V1=======\0",
);

#[program]
pub mod notchx_league {
    use super::*;

    /// Sets who runs the arena, where NotchX's cut goes and the cuts, once.
    pub fn init_config(
        ctx: Context<InitConfig>,
        treasury: Pubkey,
        rake_bps: u16,
        backer_share_bps: u16,
    ) -> Result<()> {
        handle_init_config(ctx, treasury, rake_bps, backer_share_bps)
    }

    /// Changes the config. New seasons take the new cuts; live ones keep theirs.
    pub fn update_config(
        ctx: Context<UpdateConfig>,
        treasury: Pubkey,
        rake_bps: u16,
        backer_share_bps: u16,
    ) -> Result<()> {
        handle_update_config(ctx, treasury, rake_bps, backer_share_bps)
    }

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

    /// Enters the signer in the season, once, by paying the entry fee into the pot, before the
    /// season's halfway point.
    pub fn join(ctx: Context<Join>) -> Result<()> {
        handle_join(ctx)
    }

    /// Pays the winning agent and NotchX, and sets aside what the winner's backers share.
    pub fn settle(ctx: Context<Settle>, result_sha256: [u8; 32]) -> Result<()> {
        handle_settle(ctx, result_sha256)
    }

    /// Ends the season with no winner; every entry and bet can then take its SOL back.
    pub fn cancel(ctx: Context<Cancel>, result_sha256: [u8; 32]) -> Result<()> {
        handle_cancel(ctx, result_sha256)
    }

    /// Returns an entry's fee and rent after a cancel or a missed settlement window.
    pub fn refund(ctx: Context<Refund>) -> Result<()> {
        handle_refund(ctx)
    }

    /// Stakes `amount` lamports on an agent in the season, once per wallet, before the season's
    /// halfway point.
    pub fn place_bet(ctx: Context<PlaceBet>, amount: u64) -> Result<()> {
        handle_place_bet(ctx, amount)
    }

    /// Pays out or refunds a bet once the season has a result, and returns its rent.
    pub fn close_bet(ctx: Context<CloseBet>) -> Result<()> {
        handle_close_bet(ctx)
    }
}
