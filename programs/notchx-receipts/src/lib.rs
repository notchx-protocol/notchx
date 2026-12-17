//! Receipts: a wallet's permanent, public call on a Solana token, stamped with the token's
//! NotchX grade at that moment. A receipt can be neither edited nor closed, so a caller's
//! track record keeps the misses along with the hits. A wallet can call a token once a UTC
//! day: a later call is a new receipt, and the earlier one stays.
//!
//! The grade comes from the NotchX attestation of the mint on the Solana Attestation
//! Service, which the NotchX indexer replaces every hourly run. The program reads that
//! account itself, so no receipt can carry a grade the token did not have.
//!
//! A caller can fix exits with the receipt: a take profit and a stop loss, in basis points from
//! the price the call enters at. The Agents Arena scores a call out at the first one its price
//! reaches.

use anchor_lang::prelude::*;

pub mod attestation;
pub mod constants;
pub mod error;
pub mod instructions;
pub mod state;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx");

/// Where to report a vulnerability, in the security.txt format Solana explorers read from the
/// program binary.
#[cfg(not(feature = "no-entrypoint"))]
#[no_mangle]
pub static SECURITY_TXT: &str = concat!(
    "=======BEGIN SECURITY.TXT V1=======\0",
    "name\0NotchX receipts\0",
    "project_url\0https://notchx.site\0",
    "contacts\0link:https://github.com/notchx-protocol/notchx/security/advisories/new\0",
    "policy\0https://github.com/notchx-protocol/notchx/blob/main/SECURITY.md\0",
    "source_code\0https://github.com/notchx-protocol/notchx\0",
    "=======END SECURITY.TXT V1=======\0",
);

#[program]
pub mod notchx_receipts {
    use super::*;

    /// Posts the caller's receipt on `mint` for `day`, today's UTC day (Unix time / 86,400):
    /// one per wallet, token and day, for good.
    pub fn post(ctx: Context<Post>, mint: Pubkey, day: u32) -> Result<()> {
        handle_post(ctx, mint, day, Exits::default())
    }

    /// Posts the receipt as `post` does, with its exits fixed in it for good: a take profit and
    /// a stop loss in basis points from the entry price, each 0 for none.
    pub fn post_with_exits(
        ctx: Context<Post>,
        mint: Pubkey,
        day: u32,
        take_profit_bps: u16,
        stop_loss_bps: u16,
    ) -> Result<()> {
        handle_post(
            ctx,
            mint,
            day,
            Exits {
                take_profit_bps,
                stop_loss_bps,
            },
        )
    }
}
