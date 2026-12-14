use anchor_lang::prelude::*;

use crate::{
    constants::CONFIG_SEED,
    error::LeagueError,
    state::{Config, Season, Status},
};

#[derive(Accounts)]
pub struct Cancel<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ LeagueError::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub season: Account<'info, Season>,
}

/// Ends the season with no winner, for example when no entry made enough calls. Every entry
/// and every bet can then take its SOL back.
pub fn handle_cancel(ctx: Context<Cancel>, result_sha256: [u8; 32]) -> Result<()> {
    let season = &mut ctx.accounts.season;
    season.require_settleable(Clock::get()?.unix_timestamp)?;
    season.status = Status::Refunding;
    season.result_sha256 = result_sha256;
    Ok(())
}
