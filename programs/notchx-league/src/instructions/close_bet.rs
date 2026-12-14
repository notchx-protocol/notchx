use anchor_lang::prelude::*;

use crate::{
    error::LeagueError,
    state::{pay, Bet, Season, Status},
};

#[derive(Accounts)]
pub struct CloseBet<'info> {
    #[account(mut)]
    pub bettor: Signer<'info>,
    #[account(mut)]
    pub season: Account<'info, Season>,
    #[account(mut, close = bettor, has_one = season, has_one = bettor)]
    pub bet: Account<'info, Bet>,
}

/// What a bet pays back once the season has a result, in lamports.
pub fn payout(season: &Season, bet: &Bet, now: i64) -> Result<u64> {
    if season.refunds(now)? {
        return Ok(bet.stake);
    }
    require!(season.status == Status::Settled, LeagueError::NoResultYet);
    if season.winner_weight == 0 {
        return Ok(bet.stake);
    }
    if bet.agent != season.winner {
        return Ok(0);
    }
    let winnings =
        u128::from(season.pool) * u128::from(bet.weight) / u128::from(season.winner_weight);
    u64::try_from(winnings)
        .ok()
        .and_then(|winnings| bet.stake.checked_add(winnings))
        .ok_or_else(|| error!(LeagueError::Overflow))
}

/// Pays a bet out of the escrow, or returns its stake when there is nothing to win, and returns
/// its rent. A losing bet only returns its rent.
pub fn handle_close_bet(ctx: Context<CloseBet>) -> Result<()> {
    let season = &mut ctx.accounts.season;
    let amount = payout(season, &ctx.accounts.bet, Clock::get()?.unix_timestamp)?;
    season.escrow = season
        .escrow
        .checked_sub(amount)
        .ok_or(LeagueError::Overflow)?;
    pay(
        &season.to_account_info(),
        &ctx.accounts.bettor.to_account_info(),
        amount,
    )?;
    Ok(())
}
