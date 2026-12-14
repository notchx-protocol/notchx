use anchor_lang::prelude::*;

use crate::{
    constants::ENTRY_SEED,
    error::LeagueError,
    state::{pay, Entry, Season, Status},
};

#[derive(Accounts)]
pub struct Refund<'info> {
    #[account(mut)]
    pub player: Signer<'info>,
    #[account(mut)]
    pub season: Account<'info, Season>,
    #[account(
        mut,
        close = player,
        seeds = [ENTRY_SEED, season.key().as_ref(), player.key().as_ref()],
        bump = entry.bump,
    )]
    pub entry: Account<'info, Entry>,
}

/// Returns the entry fee, and the entry's rent, to its player when the season was cancelled or
/// NotchX missed the settlement window.
pub fn handle_refund(ctx: Context<Refund>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let season = &mut ctx.accounts.season;
    let missed = season.status == Status::Open && now >= season.settle_deadline()?;
    require!(
        season.status == Status::Refunding || missed,
        LeagueError::NotRefundable
    );
    let fee = season.entry_fee;
    pay(
        &season.to_account_info(),
        &ctx.accounts.player.to_account_info(),
        fee,
    )?;
    season.pot = season.pot.checked_sub(fee).ok_or(LeagueError::Overflow)?;
    Ok(())
}
