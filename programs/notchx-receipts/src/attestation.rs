//! Reads a NotchX grade from its Solana Attestation Service account.

use anchor_lang::prelude::*;

use crate::{
    constants::{GRADES, NOTCHX_CREDENTIAL, NOTCHX_SCHEMA, SAS_PROGRAM},
    error::ReceiptError,
};

/// SAS attestation layout: discriminator, nonce (the mint), credential, schema, then the
/// data as a u32-prefixed byte vector, the signer and the expiry.
const ATTESTATION_DISCRIMINATOR: u8 = 2;
const NONCE_OFFSET: usize = 1;
const CREDENTIAL_OFFSET: usize = 33;
const SCHEMA_OFFSET: usize = 65;
const DATA_OFFSET: usize = 97;

/// The grade rank and run id in `attestation`, if it is a current NotchX attestation of
/// `mint`: owned by the attestation program, under the NotchX credential and schema, and
/// not expired at `now`.
pub fn read_grade(attestation: &AccountInfo, mint: &Pubkey, now: i64) -> Result<(u8, u32)> {
    require_keys_eq!(
        *attestation.owner,
        SAS_PROGRAM,
        ReceiptError::BadAttestation
    );
    let data = attestation.try_borrow_data()?;
    let key_at = |offset: usize| {
        data.get(offset..offset + 32)
            .and_then(|bytes| Pubkey::try_from(bytes).ok())
    };
    require!(
        data.first() == Some(&ATTESTATION_DISCRIMINATOR)
            && key_at(NONCE_OFFSET) == Some(*mint)
            && key_at(CREDENTIAL_OFFSET) == Some(NOTCHX_CREDENTIAL)
            && key_at(SCHEMA_OFFSET) == Some(NOTCHX_SCHEMA),
        ReceiptError::BadAttestation
    );

    let u32_at = |offset: usize| -> Result<u32> {
        data.get(offset..offset + 4)
            .and_then(|bytes| bytes.try_into().ok())
            .map(u32::from_le_bytes)
            .ok_or_else(|| error!(ReceiptError::BadAttestation))
    };
    let fields = DATA_OFFSET + 4;
    let fields_end = fields + u32_at(DATA_OFFSET)? as usize;
    // The expiry follows the data and the 32-byte signer.
    let expiry = data
        .get(fields_end + 32..fields_end + 40)
        .and_then(|bytes| bytes.try_into().ok())
        .map(i64::from_le_bytes)
        .ok_or(ReceiptError::BadAttestation)?;
    require!(now < expiry, ReceiptError::BadAttestation);

    // The schema starts with the grade, a u32-prefixed string, then score_x10 (u16) and
    // run_id (u32).
    let grade_start = fields + 4;
    let grade_end = grade_start + u32_at(fields)? as usize;
    let run_at = grade_end + 2;
    require!(run_at + 4 <= fields_end, ReceiptError::BadAttestation);
    let grade = GRADES
        .iter()
        .position(|candidate| Some(candidate.as_bytes()) == data.get(grade_start..grade_end))
        .and_then(|rank| u8::try_from(rank).ok())
        .ok_or(ReceiptError::BadAttestation)?;
    Ok((grade, u32_at(run_at)?))
}
