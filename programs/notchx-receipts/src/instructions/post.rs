use anchor_lang::prelude::*;

use crate::{
    attestation::read_grade,
    constants::{
        MAX_STOP_LOSS_BPS, MAX_TAKE_PROFIT_BPS, MIN_EXIT_BPS, RECEIPT_SEED, SECONDS_PER_DAY,
    },
    error::ReceiptError,
    state::{Exits, Receipt},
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

/// An exit is 0 for none, or a level from MIN_EXIT_BPS to `max`.
fn is_exit(bps: u16, max: u16) -> bool {
    bps == 0 || (MIN_EXIT_BPS..=max).contains(&bps)
}

pub fn handle_post(ctx: Context<Post>, mint: Pubkey, day: u32, exits: Exits) -> Result<()> {
    require!(
        is_exit(exits.take_profit_bps, MAX_TAKE_PROFIT_BPS)
            && is_exit(exits.stop_loss_bps, MAX_STOP_LOSS_BPS),
        ReceiptError::BadExit
    );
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
        take_profit_bps: exits.take_profit_bps,
        stop_loss_bps: exits.stop_loss_bps,
    });
    Ok(())
}
