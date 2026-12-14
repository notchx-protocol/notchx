use anchor_lang::prelude::*;

/// The NotchX wallet: the only one that opens and settles seasons.
pub const ADMIN: Pubkey = pubkey!("7ThWmmKvpFHn7RPwYuYdPYy5SmuCoEHjWDae8ug2EE8x");

pub const SEASON_SEED: &[u8] = b"season";
pub const ENTRY_SEED: &[u8] = b"entry";

/// The most NotchX may keep from a pot, in basis points.
pub const MAX_FEE_BPS: u16 = 2_000;
/// How long NotchX has to settle after a season ends. After that, entries take their fees back.
pub const SETTLE_WINDOW: i64 = 3 * 24 * 60 * 60;
