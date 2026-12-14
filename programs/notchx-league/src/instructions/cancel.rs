use anchor_lang::prelude::*;

use crate::{
    constants::ADMIN,
    error::LeagueError,
    state::{Season, Status},
};

#[derive(Accounts)]
pub struct Cancel<'info> {
    #[account(address = ADMIN @ LeagueError::NotAdmin)]
    pub admin: Signer<'info>,
    #[account(mut)]
    pub season: Account<'info, Season>,
}

/// Ends the season with no winner, for example when no entry made enough calls. Every entry
/// can then take its fee back.
pub fn handle_cancel(ctx: Context<Cancel>, result_sha256: [u8; 32]) -> Result<()> {
    let season = &mut ctx.accounts.season;
    season.require_settleable(Clock::get()?.unix_timestamp)?;
    season.status = Status::Refunding;
    season.result_sha256 = result_sha256;
    Ok(())
}
