use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct Receipt {
    /// First, so clients can list a token's receipts with one memcmp filter.
    pub mint: Pubkey,
    pub caller: Pubkey,
    /// The token's grade when the receipt was posted, as a rank in `GRADES`.
    pub grade: u8,
    /// The NotchX run that gave that grade.
    pub run_id: u32,
    pub posted_at: i64,
    pub bump: u8,
}
