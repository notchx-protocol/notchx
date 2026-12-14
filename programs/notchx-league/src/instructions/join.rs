use anchor_lang::prelude::*;
use anchor_lang::system_program::{transfer, Transfer};

use crate::{
    constants::ENTRY_SEED,
    error::LeagueError,
    state::{Entry, Season, Status},
};

#[derive(Accounts)]
pub struct Join<'info> {
    #[account(mut)]
    pub player: Signer<'info>,
    #[account(mut)]
    pub season: Account<'info, Season>,
    #[account(
        init,
        payer = player,
        space = 8 + Entry::INIT_SPACE,
        seeds = [ENTRY_SEED, season.key().as_ref(), player.key().as_ref()],
        bump,
    )]
    pub entry: Account<'info, Entry>,
    pub system_program: Program<'info, System>,
}

pub fn handle_join(ctx: Context<Join>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let season = &mut ctx.accounts.season;
    require!(
        season.status == Status::Open && now < season.lock_at()?,
        LeagueError::SeasonClosed
    );
    transfer(
        CpiContext::new(
            ctx.accounts.system_program.key(),
            Transfer {
                from: ctx.accounts.player.to_account_info(),
                to: season.to_account_info(),
            },
        ),
        season.entry_fee,
    )?;
    season.pot = season
        .pot
        .checked_add(season.entry_fee)
        .ok_or(LeagueError::Overflow)?;
    season.entrants = season
        .entrants
        .checked_add(1)
        .ok_or(LeagueError::Overflow)?;
    ctx.accounts.entry.set_inner(Entry {
        season: season.key(),
        player: ctx.accounts.player.key(),
        joined_at: now,
        staked: 0,
        weight: 0,
        backers: 0,
        bump: ctx.bumps.entry,
    });
    Ok(())
}
