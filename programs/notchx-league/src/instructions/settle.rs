use anchor_lang::prelude::*;

use crate::{
    constants::{ADMIN, ENTRY_SEED},
    error::LeagueError,
    state::{pay, Entry, Season, Status},
};

#[derive(Accounts)]
pub struct Settle<'info> {
    #[account(mut, address = ADMIN @ LeagueError::NotAdmin)]
    pub admin: Signer<'info>,
    #[account(mut)]
    pub season: Account<'info, Season>,
    #[account(
        seeds = [ENTRY_SEED, season.key().as_ref(), winner.key().as_ref()],
        bump = entry.bump,
    )]
    pub entry: Account<'info, Entry>,
    /// CHECK: receives the prize; the entry's seeds tie it to the season.
    #[account(mut)]
    pub winner: UncheckedAccount<'info>,
}

/// Pays the pot, less the NotchX fee, to the winning entry. `result_sha256` is the hash of the
/// published scores, so anyone can check the winner against them.
pub fn handle_settle(ctx: Context<Settle>, result_sha256: [u8; 32]) -> Result<()> {
    let season = &mut ctx.accounts.season;
    season.require_settleable(Clock::get()?.unix_timestamp)?;
    let fee = u64::try_from(u128::from(season.pot) * u128::from(season.fee_bps) / 10_000)
        .map_err(|_| LeagueError::Overflow)?;
    let prize = season.pot - fee;
    let pot = season.to_account_info();
    pay(&pot, &ctx.accounts.winner.to_account_info(), prize)?;
    pay(&pot, &ctx.accounts.admin.to_account_info(), fee)?;
    season.pot = 0;
    season.status = Status::Settled;
    season.winner = ctx.accounts.winner.key();
    season.result_sha256 = result_sha256;
    Ok(())
}
