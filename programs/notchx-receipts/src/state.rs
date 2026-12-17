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
    /// Where the caller takes profit: basis points above the entry price, 0 for none.
    pub take_profit_bps: u16,
    /// Where the caller stops a loss: basis points below the entry price, 0 for none.
    pub stop_loss_bps: u16,
}

/// A call's exits, as `post_with_exits` takes them.
#[derive(Default)]
pub struct Exits {
    pub take_profit_bps: u16,
    pub stop_loss_bps: u16,
}
