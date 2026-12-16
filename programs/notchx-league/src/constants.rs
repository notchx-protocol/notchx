use anchor_lang::prelude::*;

/// The NotchX wallet that sets up the config, once. From then on, the config names the admin.
pub const ADMIN: Pubkey = pubkey!("7ThWmmKvpFHn7RPwYuYdPYy5SmuCoEHjWDae8ug2EE8x");

pub const CONFIG_SEED: &[u8] = b"config";
pub const SEASON_SEED: &[u8] = b"season";
pub const ENTRY_SEED: &[u8] = b"entry";
pub const BET_SEED: &[u8] = b"bet";

/// The most NotchX may keep from an entry pot, in basis points.
pub const MAX_FEE_BPS: u16 = 2_000;
/// The most NotchX may keep from what backers win, in basis points.
pub const MAX_RAKE_BPS: u16 = 1_000;
/// The most of a winner's prize that may go to its backers, in basis points.
pub const MAX_BACKER_SHARE_BPS: u16 = 5_000;
/// How long NotchX has to settle after a season ends. After that, everyone takes their SOL back.
pub const SETTLE_WINDOW: i64 = 3 * 24 * 60 * 60;

/// The least a bet stakes, in lamports: 0.01 test SOL. There is no most: a bettor stakes what
/// their wallet holds.
pub const MIN_STAKE: u64 = 10_000_000;
/// A stake placed when the season starts counts this much extra, in basis points, falling to
/// nothing when bets close: backing an agent before its form shows earns a bigger share.
pub const EARLY_BONUS_BPS: u64 = 10_000;
