use anchor_lang::prelude::*;

use crate::{
    constants::{CONFIG_SEED, MAX_FEE_BPS, SEASON_SEED},
    error::LeagueError,
    state::{Config, Season, Status},
};

#[derive(Accounts)]
#[instruction(id: u32)]
pub struct CreateSeason<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ LeagueError::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = admin,
        space = 8 + Season::INIT_SPACE,
        seeds = [SEASON_SEED, id.to_le_bytes().as_ref()],
        bump,
    )]
    pub season: Account<'info, Season>,
    pub system_program: Program<'info, System>,
}

pub fn handle_create_season(
    ctx: Context<CreateSeason>,
    id: u32,
    entry_fee: u64,
    starts_at: i64,
    ends_at: i64,
    fee_bps: u16,
) -> Result<()> {
    require!(
        entry_fee > 0 && starts_at < ends_at && fee_bps <= MAX_FEE_BPS,
        LeagueError::BadSeason
    );
    let config = &ctx.accounts.config;
    ctx.accounts.season.set_inner(Season {
        id,
        entry_fee,
        starts_at,
        ends_at,
        fee_bps,
        rake_bps: config.rake_bps,
        backer_share_bps: config.backer_share_bps,
        entrants: 0,
        pot: 0,
        staked: 0,
        bets: 0,
        escrow: 0,
        pool: 0,
        winner_weight: 0,
        status: Status::Open,
        winner: Pubkey::default(),
        result_sha256: [0; 32],
        bump: ctx.bumps.season,
    });
    Ok(())
}
