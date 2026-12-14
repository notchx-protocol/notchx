use anchor_lang::prelude::*;

use crate::{
    constants::CONFIG_SEED,
    error::LeagueError,
    state::{pay, share_bps, Config, Entry, Season, Status},
};

#[derive(Accounts)]
pub struct Settle<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ LeagueError::NotAdmin,
        has_one = treasury @ LeagueError::BadConfig,
    )]
    pub config: Account<'info, Config>,
    /// CHECK: receives NotchX's fee and commission; the config names it.
    #[account(mut)]
    pub treasury: UncheckedAccount<'info>,
    #[account(mut)]
    pub season: Account<'info, Season>,
    /// The winning entry: only an entrant can win.
    #[account(has_one = season)]
    pub entry: Account<'info, Entry>,
    /// CHECK: receives the prize; it is the entry's player.
    #[account(mut, address = entry.player)]
    pub winner: UncheckedAccount<'info>,
}

/// What a settlement moves, in lamports.
struct Split {
    /// To the winning agent.
    prize: u64,
    /// To NotchX: its cut of the pot and its commission on what backers win.
    treasury: u64,
    /// Kept in the season for the winner's backers, on top of their stakes.
    pool: u64,
    /// Taken out of the escrow for NotchX.
    rake: u64,
    /// Moved from the pot into the escrow for the winner's backers.
    bonus: u64,
}

fn split(season: &Season, winner: &Entry) -> Result<Split> {
    let fee = share_bps(season.pot, season.fee_bps)?;
    let prize = season.pot - fee;
    if winner.weight == 0 {
        // Nobody backed the winner: the agent keeps its whole prize and every stake goes back.
        return Ok(Split {
            prize,
            treasury: fee,
            pool: 0,
            rake: 0,
            bonus: 0,
        });
    }
    let bonus = share_bps(prize, season.backer_share_bps)?;
    let losing = season
        .staked
        .checked_sub(winner.staked)
        .ok_or(LeagueError::Overflow)?;
    let rake = share_bps(losing, season.rake_bps)?;
    Ok(Split {
        prize: prize - bonus,
        treasury: fee.checked_add(rake).ok_or(LeagueError::Overflow)?,
        pool: (losing - rake)
            .checked_add(bonus)
            .ok_or(LeagueError::Overflow)?,
        rake,
        bonus,
    })
}

/// Pays the winning agent its prize and NotchX its fee and commission, and sets aside what the
/// winner's backers share. `result_sha256` is the hash of the published scores, so anyone can
/// check the winner against them.
pub fn handle_settle(ctx: Context<Settle>, result_sha256: [u8; 32]) -> Result<()> {
    let season = &mut ctx.accounts.season;
    season.require_settleable(Clock::get()?.unix_timestamp)?;
    let entry = &ctx.accounts.entry;
    let split = split(season, entry)?;
    let account = season.to_account_info();
    pay(
        &account,
        &ctx.accounts.winner.to_account_info(),
        split.prize,
    )?;
    pay(
        &account,
        &ctx.accounts.treasury.to_account_info(),
        split.treasury,
    )?;
    season.escrow = season
        .escrow
        .checked_sub(split.rake)
        .and_then(|escrow| escrow.checked_add(split.bonus))
        .ok_or(LeagueError::Overflow)?;
    season.pot = 0;
    season.pool = split.pool;
    season.winner_weight = entry.weight;
    season.status = Status::Settled;
    season.winner = entry.player;
    season.result_sha256 = result_sha256;
    Ok(())
}
