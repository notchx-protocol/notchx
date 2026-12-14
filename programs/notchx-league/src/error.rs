use anchor_lang::prelude::*;

#[error_code]
pub enum LeagueError {
    #[msg("Only the NotchX wallet can do this")]
    NotAdmin,
    #[msg("A season needs a fee, a start before its end and a fee share of at most 20%")]
    BadSeason,
    #[msg("This season no longer takes entries")]
    SeasonClosed,
    #[msg("This season cannot be settled now")]
    NotSettleable,
    #[msg("This season does not refund entries")]
    NotRefundable,
    #[msg("Arithmetic overflow")]
    Overflow,
}
