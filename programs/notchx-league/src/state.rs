use anchor_lang::prelude::*;

use crate::{
    constants::{EARLY_BONUS_BPS, SETTLE_WINDOW},
    error::LeagueError,
};

/// Who runs the arena and where NotchX's cut goes. Each season copies the cuts when it opens.
#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub treasury: Pubkey,
    /// NotchX's commission on what backers win, in basis points.
    pub rake_bps: u16,
    /// The share of the winner's prize that goes to its backers, in basis points.
    pub backer_share_bps: u16,
    pub bump: u8,
}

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
    /// NotchX's cut of the entry pot, in basis points.
    pub fee_bps: u16,
    /// Copied from the config when the season opens, so a change never reaches a live season.
    pub rake_bps: u16,
    pub backer_share_bps: u16,
    pub entrants: u32,
    /// Entry fees held, in lamports, on top of the account's rent.
    pub pot: u64,
    /// Every stake ever placed, in lamports.
    pub staked: u64,
    pub bets: u32,
    /// Lamports held for bets: the stakes, and after settlement the winner's backers' winnings.
    pub escrow: u64,
    /// Set at settlement: what the winner's backers share on top of their stakes, which is every
    /// losing stake less the NotchX commission, plus their share of the winner's prize.
    pub pool: u64,
    /// Set at settlement: the total weight of the stakes on the winner. Zero means every stake
    /// goes back.
    pub winner_weight: u64,
    pub status: Status,
    pub winner: Pubkey,
    /// SHA-256 of the published scores, set when the season is settled or cancelled.
    pub result_sha256: [u8; 32],
    pub bump: u8,
}

impl Season {
    /// When everyone may take their SOL back if NotchX has not settled.
    pub fn settle_deadline(&self) -> Result<i64> {
        self.ends_at
            .checked_add(SETTLE_WINDOW)
            .ok_or_else(|| error!(LeagueError::Overflow))
    }

    /// Halfway through the season. Entries and bets close together, so backers know the whole
    /// field and nobody backs a winner already in sight.
    pub fn lock_at(&self) -> Result<i64> {
        self.ends_at
            .checked_sub(self.starts_at)
            .and_then(|length| self.starts_at.checked_add(length / 2))
            .ok_or_else(|| error!(LeagueError::Overflow))
    }

    /// What a stake placed at `now` counts for in the payout: up to twice the stake at the start,
    /// falling evenly to the stake itself at the lock.
    pub fn stake_weight(&self, stake: u64, now: i64) -> Result<u64> {
        let lock = self.lock_at()?;
        let window = lock.saturating_sub(self.starts_at);
        if window <= 0 {
            return Ok(stake);
        }
        let remaining = lock
            .saturating_sub(now.max(self.starts_at))
            .clamp(0, window);
        let bonus =
            u128::from(stake) * u128::from(remaining.unsigned_abs()) * u128::from(EARLY_BONUS_BPS)
                / 10_000
                / u128::from(window.unsigned_abs());
        u64::try_from(bonus)
            .ok()
            .and_then(|bonus| stake.checked_add(bonus))
            .ok_or_else(|| error!(LeagueError::Overflow))
    }

    /// A season can be settled or cancelled once, after it ends and before refunds open.
    pub fn require_settleable(&self, now: i64) -> Result<()> {
        require!(
            self.status == Status::Open && now >= self.ends_at && now < self.settle_deadline()?,
            LeagueError::NotSettleable
        );
        Ok(())
    }

    /// Whether everyone takes their SOL back: the season was cancelled, or NotchX missed the
    /// settlement window.
    pub fn refunds(&self, now: i64) -> Result<bool> {
        Ok(self.status == Status::Refunding
            || (self.status == Status::Open && now >= self.settle_deadline()?))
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
    /// Every stake on this agent, in lamports.
    pub staked: u64,
    /// The stakes' weights: see `Season::stake_weight`.
    pub weight: u64,
    pub backers: u32,
    pub bump: u8,
}

/// One wallet's stake on one agent, placed once per season and never changed.
#[account]
#[derive(InitSpace)]
pub struct Bet {
    pub season: Pubkey,
    pub bettor: Pubkey,
    pub agent: Pubkey,
    /// Lamports.
    pub stake: u64,
    pub weight: u64,
    pub placed_at: i64,
    pub bump: u8,
}

/// `amount` × `bps` / 10 000, rounded down.
pub fn share_bps(amount: u64, bps: u16) -> Result<u64> {
    u64::try_from(u128::from(amount) * u128::from(bps) / 10_000)
        .map_err(|_| error!(LeagueError::Overflow))
}

/// Moves lamports out of a program-owned account. The pot and escrow are tracked apart from
/// rent, so paying at most what they track keeps the account rent-exempt.
pub fn pay(from: &AccountInfo, to: &AccountInfo, lamports: u64) -> Result<()> {
    if lamports == 0 {
        return Ok(());
    }
    let mut source = from.try_borrow_mut_lamports()?;
    let mut target = to.try_borrow_mut_lamports()?;
    **source = source.checked_sub(lamports).ok_or(LeagueError::Overflow)?;
    **target = target.checked_add(lamports).ok_or(LeagueError::Overflow)?;
    Ok(())
}
