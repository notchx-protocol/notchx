use anchor_lang::prelude::*;

use crate::{
    constants::{ADMIN, CONFIG_SEED, MAX_BACKER_SHARE_BPS, MAX_RAKE_BPS},
    error::LeagueError,
    state::Config,
};

#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut, address = ADMIN @ LeagueError::NotAdmin)]
    pub admin: Signer<'info>,
    #[account(
        init,
        payer = admin,
        space = 8 + Config::INIT_SPACE,
        seeds = [CONFIG_SEED],
        bump,
    )]
    pub config: Account<'info, Config>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    pub admin: Signer<'info>,
    /// Signs too, so the arena can never pass to a key nobody holds.
    pub new_admin: Signer<'info>,
    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ LeagueError::NotAdmin,
    )]
    pub config: Account<'info, Config>,
}

fn checked(treasury: Pubkey, rake_bps: u16, backer_share_bps: u16) -> Result<()> {
    require!(
        treasury != Pubkey::default()
            && rake_bps <= MAX_RAKE_BPS
            && backer_share_bps <= MAX_BACKER_SHARE_BPS,
        LeagueError::BadConfig
    );
    Ok(())
}

pub fn handle_init_config(
    ctx: Context<InitConfig>,
    treasury: Pubkey,
    rake_bps: u16,
    backer_share_bps: u16,
) -> Result<()> {
    checked(treasury, rake_bps, backer_share_bps)?;
    ctx.accounts.config.set_inner(Config {
        admin: ctx.accounts.admin.key(),
        treasury,
        rake_bps,
        backer_share_bps,
        bump: ctx.bumps.config,
    });
    Ok(())
}

pub fn handle_update_config(
    ctx: Context<UpdateConfig>,
    treasury: Pubkey,
    rake_bps: u16,
    backer_share_bps: u16,
) -> Result<()> {
    checked(treasury, rake_bps, backer_share_bps)?;
    let config = &mut ctx.accounts.config;
    config.admin = ctx.accounts.new_admin.key();
    config.treasury = treasury;
    config.rake_bps = rake_bps;
    config.backer_share_bps = backer_share_bps;
    Ok(())
}
