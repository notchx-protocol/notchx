//! Receipts: a wallet's permanent, public call on a Solana token, stamped with the token's
//! NotchX grade at that moment. A receipt can be neither edited nor closed, so a caller's
//! track record keeps the misses along with the hits.
//!
//! The grade comes from the NotchX attestation of the mint on the Solana Attestation
//! Service, which the NotchX indexer replaces every hourly run. The program reads that
//! account itself, so no receipt can carry a grade the token did not have.

use anchor_lang::prelude::*;

pub mod constants;
pub mod error;
pub mod state;

pub use constants::*;
pub use state::*;

use error::ReceiptError;

declare_id!("Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx");

/// SAS attestation layout: discriminator, nonce (the mint), credential, schema, then the
/// data as a u32-prefixed byte vector, the signer and the expiry.
const ATTESTATION_DISCRIMINATOR: u8 = 2;
const NONCE_OFFSET: usize = 1;
const CREDENTIAL_OFFSET: usize = 33;
const SCHEMA_OFFSET: usize = 65;
const DATA_OFFSET: usize = 97;

#[program]
pub mod notchx_receipts {
    use super::*;

    /// Posts the caller's receipt on `mint`: one per wallet and token, for good.
    pub fn post(ctx: Context<Post>, mint: Pubkey) -> Result<()> {
        let posted_at = Clock::get()?.unix_timestamp;
        let (grade, run_id) = read_grade(&ctx.accounts.attestation, &mint, posted_at)?;
        ctx.accounts.receipt.set_inner(Receipt {
            mint,
            caller: ctx.accounts.caller.key(),
            grade,
            run_id,
            posted_at,
            bump: ctx.bumps.receipt,
        });
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(mint: Pubkey)]
pub struct Post<'info> {
    #[account(mut)]
    pub caller: Signer<'info>,
    /// CHECK: `read_grade` checks it is a current NotchX attestation of `mint`.
    pub attestation: UncheckedAccount<'info>,
    #[account(
        init,
        payer = caller,
        space = 8 + Receipt::INIT_SPACE,
        seeds = [RECEIPT_SEED, mint.as_ref(), caller.key().as_ref()],
        bump,
    )]
    pub receipt: Account<'info, Receipt>,
    pub system_program: Program<'info, System>,
}

/// The grade rank and run id in `attestation`, if it is a current NotchX attestation of
/// `mint`: owned by the attestation program, under the NotchX credential and schema, and
/// not expired at `now`.
fn read_grade(attestation: &AccountInfo, mint: &Pubkey, now: i64) -> Result<(u8, u32)> {
    require_keys_eq!(
        *attestation.owner,
        SAS_PROGRAM,
        ReceiptError::BadAttestation
    );
    let data = attestation.try_borrow_data()?;
    let key_at = |offset: usize| {
        data.get(offset..offset + 32)
            .and_then(|bytes| Pubkey::try_from(bytes).ok())
    };
    require!(
        data.first() == Some(&ATTESTATION_DISCRIMINATOR)
            && key_at(NONCE_OFFSET) == Some(*mint)
            && key_at(CREDENTIAL_OFFSET) == Some(NOTCHX_CREDENTIAL)
            && key_at(SCHEMA_OFFSET) == Some(NOTCHX_SCHEMA),
        ReceiptError::BadAttestation
    );

    let u32_at = |offset: usize| -> Result<u32> {
        data.get(offset..offset + 4)
            .and_then(|bytes| bytes.try_into().ok())
            .map(u32::from_le_bytes)
            .ok_or_else(|| error!(ReceiptError::BadAttestation))
    };
    let fields = DATA_OFFSET + 4;
    let fields_end = fields + u32_at(DATA_OFFSET)? as usize;
    // The expiry follows the data and the 32-byte signer.
    let expiry = data
        .get(fields_end + 32..fields_end + 40)
        .and_then(|bytes| bytes.try_into().ok())
        .map(i64::from_le_bytes)
        .ok_or(ReceiptError::BadAttestation)?;
    require!(now < expiry, ReceiptError::BadAttestation);

    // The schema starts with the grade, a u32-prefixed string, then score_x10 (u16) and
    // run_id (u32).
    let grade_start = fields + 4;
    let grade_end = grade_start + u32_at(fields)? as usize;
    let run_at = grade_end + 2;
    require!(run_at + 4 <= fields_end, ReceiptError::BadAttestation);
    let grade = GRADES
        .iter()
        .position(|candidate| Some(candidate.as_bytes()) == data.get(grade_start..grade_end))
        .and_then(|rank| u8::try_from(rank).ok())
        .ok_or(ReceiptError::BadAttestation)?;
    Ok((grade, u32_at(run_at)?))
}
