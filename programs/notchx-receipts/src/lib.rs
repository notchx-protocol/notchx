//! Receipts: a wallet's permanent, public call on a Solana token, stamped with the token's
//! NotchX grade at that moment. A receipt can be neither edited nor closed, so a caller's
//! track record keeps the misses along with the hits. A wallet can call a token once a UTC
//! day: a later call is a new receipt, and the earlier one stays.
//!
//! The grade comes from the NotchX attestation of the mint on the Solana Attestation
//! Service, which the NotchX indexer replaces every hourly run. The program reads that
//! account itself, so no receipt can carry a grade the token did not have.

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

#[program]
pub mod notchx_receipts {
    use super::*;

    /// Posts the caller's receipt on `mint` for `day`, today's UTC day (Unix time / 86,400):
    /// one per wallet, token and day, for good.
    pub fn post(ctx: Context<Post>, mint: Pubkey, day: u32) -> Result<()> {
        handle_post(ctx, mint, day)
    }
}
