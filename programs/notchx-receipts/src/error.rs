use anchor_lang::prelude::*;

#[error_code]
pub enum ReceiptError {
    #[msg("Not a current NotchX attestation of this mint")]
    BadAttestation,
    #[msg("The day is not today's UTC day")]
    WrongDay,
    #[msg(
        "An exit must be 0 for none, or from 1% to 500% up (take profit) or 99% down (stop loss)"
    )]
    BadExit,
}
