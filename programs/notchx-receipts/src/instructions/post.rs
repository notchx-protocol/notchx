use anchor_lang::prelude::*;

use crate::{
    attestation::read_grade,
    constants::{RECEIPT_SEED, SECONDS_PER_DAY},
    error::ReceiptError,
    state::Receipt,
};

#[derive(Accounts)]
#[instruction(mint: Pubkey, day: u32)]
pub struct Post<'info> {
    #[account(mut)]
    pub caller: Signer<'info>,
    /// CHECK: `read_grade` checks it is a current NotchX attestation of `mint`.
    pub attestation: UncheckedAccount<'info>,
    #[account(
        init,
        payer = caller,
        space = 8 + Receipt::INIT_SPACE,
        seeds = [RECEIPT_SEED, mint.as_ref(), caller.key().as_ref(), &day.to_le_bytes()],
        bump,
    )]
    pub receipt: Account<'info, Receipt>,
    pub system_program: Program<'info, System>,
}

pub fn handle_post(ctx: Context<Post>, mint: Pubkey, day: u32) -> Result<()> {
    let posted_at = Clock::get()?.unix_timestamp;
    // The day is in the seeds so the client can derive the address; it must be today's.
    require!(
        i64::from(day) == posted_at.div_euclid(SECONDS_PER_DAY),
        ReceiptError::WrongDay
    );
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
