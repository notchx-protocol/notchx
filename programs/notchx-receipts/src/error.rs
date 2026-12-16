use anchor_lang::prelude::*;

#[error_code]
pub enum ReceiptError {
    #[msg("Not a current NotchX attestation of this mint")]
    BadAttestation,
    #[msg("The day is not today's UTC day")]
    WrongDay,
}
