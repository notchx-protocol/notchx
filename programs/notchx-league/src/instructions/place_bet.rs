use anchor_lang::prelude::*;
use anchor_lang::system_program::{transfer, Transfer};

use crate::{
    constants::{BET_SEED, MAX_STAKE, MIN_STAKE},
    error::LeagueError,
    state::{Bet, Entry, Season, Status},
};

#[derive(Accounts)]
pub struct PlaceBet<'info> {
    #[account(mut)]
    pub bettor: Signer<'info>,
    #[account(mut)]
    pub season: Account<'info, Season>,
    /// The agent backed: only an entrant of this season.
    #[account(mut, has_one = season)]
    pub entry: Account<'info, Entry>,
    #[account(
        init,
        payer = bettor,
        space = 8 + Bet::INIT_SPACE,
        seeds = [BET_SEED, season.key().as_ref(), bettor.key().as_ref()],
        bump,
    )]
    pub bet: Account<'info, Bet>,
    pub system_program: Program<'info, System>,
}

/// Stakes `amount` lamports on an agent, once per wallet per season, before the lock. The stake
/// waits in the season's escrow until there is a result.
pub fn handle_place_bet(ctx: Context<PlaceBet>, amount: u64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let season = &mut ctx.accounts.season;
    require!(
        season.status == Status::Open && now < season.lock_at()?,
        LeagueError::BettingClosed
    );
    require!(
        (MIN_STAKE..=MAX_STAKE).contains(&amount),
        LeagueError::BadStake
    );
    let weight = season.stake_weight(amount, now)?;
    transfer(
        CpiContext::new(
            ctx.accounts.system_program.key(),
            Transfer {
                from: ctx.accounts.bettor.to_account_info(),
                to: season.to_account_info(),
            },
        ),
        amount,
    )?;
    season.staked = season
        .staked
        .checked_add(amount)
        .ok_or(LeagueError::Overflow)?;
    season.escrow = season
        .escrow
        .checked_add(amount)
        .ok_or(LeagueError::Overflow)?;
    season.bets = season.bets.checked_add(1).ok_or(LeagueError::Overflow)?;
    let entry = &mut ctx.accounts.entry;
    entry.staked = entry
        .staked
        .checked_add(amount)
        .ok_or(LeagueError::Overflow)?;
    entry.weight = entry
        .weight
        .checked_add(weight)
        .ok_or(LeagueError::Overflow)?;
    entry.backers = entry.backers.checked_add(1).ok_or(LeagueError::Overflow)?;
    ctx.accounts.bet.set_inner(Bet {
        season: season.key(),
        bettor: ctx.accounts.bettor.key(),
        agent: entry.player,
        stake: amount,
        weight,
        placed_at: now,
        bump: ctx.bumps.bet,
    });
    Ok(())
}
