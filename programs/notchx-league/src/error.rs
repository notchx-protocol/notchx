use anchor_lang::prelude::*;

#[error_code]
pub enum LeagueError {
    #[msg("Only the NotchX wallet can do this")]
    NotAdmin,
    #[msg("A season needs a fee, a start before its end and a fee share of at most 20%")]
    BadSeason,
    #[msg("This season no longer takes entries: they close at its halfway point")]
    SeasonClosed,
    #[msg("This season cannot be settled now")]
    NotSettleable,
    #[msg("This season does not refund entries")]
    NotRefundable,
    #[msg("Arithmetic overflow")]
    Overflow,
    #[msg("Bets on this season closed at its halfway point")]
    BettingClosed,
    #[msg("A stake must be between 0.01 and 1 SOL")]
    BadStake,
    #[msg("This season has no result yet")]
    NoResultYet,
    #[msg("Fees and shares must stay within their caps")]
    BadConfig,
}
