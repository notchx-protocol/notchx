use anchor_lang::prelude::*;

use crate::{constants::SETTLE_WINDOW, error::LeagueError};

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum Status {
    Open,
    Settled,
    Refunding,
}

#[account]
#[derive(InitSpace)]
pub struct Season {
    pub id: u32,
    /// Lamports.
    pub entry_fee: u64,
    pub starts_at: i64,
    pub ends_at: i64,
    pub fee_bps: u16,
    pub entrants: u32,
    /// Lamports held for the season, on top of the account's rent.
    pub pot: u64,
    pub status: Status,
    pub winner: Pubkey,
    /// SHA-256 of the published scores, set when the season is settled or cancelled.
    pub result_sha256: [u8; 32],
    pub bump: u8,
}

impl Season {
    /// When entries may start taking their fees back if NotchX has not settled.
    pub fn settle_deadline(&self) -> Result<i64> {
        self.ends_at
            .checked_add(SETTLE_WINDOW)
            .ok_or_else(|| error!(LeagueError::Overflow))
    }

    /// A season can be settled or cancelled once, after it ends and before entries may refund.
    pub fn require_settleable(&self, now: i64) -> Result<()> {
        require!(
            self.status == Status::Open && now >= self.ends_at && now < self.settle_deadline()?,
            LeagueError::NotSettleable
        );
        Ok(())
    }
}

#[account]
#[derive(InitSpace)]
pub struct Entry {
    /// First, so clients can list a season's entries with one memcmp filter.
    pub season: Pubkey,
    pub player: Pubkey,
    /// Only calls posted after this count, so nobody joins on calls that already worked.
    pub joined_at: i64,
    pub bump: u8,
}

/// Moves lamports out of a program-owned account. The pot is tracked apart from the rent, so
/// paying at most the pot keeps the season rent-exempt.
pub fn pay(from: &AccountInfo, to: &AccountInfo, lamports: u64) -> Result<()> {
    let mut source = from.try_borrow_mut_lamports()?;
    let mut target = to.try_borrow_mut_lamports()?;
    **source = source.checked_sub(lamports).ok_or(LeagueError::Overflow)?;
    **target = target.checked_add(lamports).ok_or(LeagueError::Overflow)?;
    Ok(())
}
