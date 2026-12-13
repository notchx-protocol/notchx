//! Grade bounties: holders of a token lock SOL for the token's team, paid out only if the
//! token's NotchX grade reaches a target before a deadline, and refunded otherwise.
//!
//! The grade comes from the NotchX attestation of the mint on the Solana Attestation
//! Service, which the NotchX indexer replaces every hourly run. The program reads that
//! account itself, so nobody approves a payout or a refund.

use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

declare_id!("Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx");

pub const SAS_PROGRAM: Pubkey = pubkey!("22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG");
/// The NotchX credential and its grade schema on devnet, as the indexer created them.
pub const NOTCHX_CREDENTIAL: Pubkey = pubkey!("CF7U6aEtS5oLAmEkLqjr2HsCkQn5hpjV97Du7EYstVXi");
pub const NOTCHX_SCHEMA: Pubkey = pubkey!("ACUG6gCp4ZEiroBihrUzXXpbP7fj1V8FNtTNxFwq6sxG");

/// Grades from worst to best: a grade's index is its rank.
pub const GRADES: [&str; 10] = ["D", "C", "CC", "CCC", "B", "BB", "BBB", "A", "AA", "AAA"];

/// The latest deadline a bounty may set, from when it opens.
pub const MAX_DURATION_SECONDS: i64 = 90 * 24 * 60 * 60;

pub const BOUNTY_SEED: &[u8] = b"bounty";
pub const CONTRIBUTION_SEED: &[u8] = b"contribution";

/// SAS attestation layout: discriminator, nonce (the mint), credential, schema, then the
/// data as a u32-prefixed byte vector, the signer and the expiry.
const ATTESTATION_DISCRIMINATOR: u8 = 2;
const NONCE_OFFSET: usize = 1;
const CREDENTIAL_OFFSET: usize = 33;
const SCHEMA_OFFSET: usize = 65;
const DATA_OFFSET: usize = 97;

#[program]
pub mod notchx_bounty {
    use super::*;

    /// Opens a bounty paying `payee` once the grade of `mint` reaches `target`, a rank in
    /// `GRADES`. The grade must be below the target today.
    pub fn open(
        ctx: Context<Open>,
        mint: Pubkey,
        payee: Pubkey,
        target: u8,
        deadline: i64,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(usize::from(target) < GRADES.len(), BountyError::BadTarget);
        require!(
            deadline > now && deadline <= now + MAX_DURATION_SECONDS,
            BountyError::BadDeadline
        );
        require!(
            grade(&ctx.accounts.attestation, &mint, now)? < target,
            BountyError::GradeAlreadyMet
        );
        ctx.accounts.bounty.set_inner(Bounty {
            mint,
            payee,
            target,
            deadline,
            total: 0,
            is_paid: false,
            bump: ctx.bumps.bounty,
        });
        Ok(())
    }

    /// Adds lamports to a bounty before its deadline.
    pub fn fund(ctx: Context<Fund>, amount: u64) -> Result<()> {
        require!(amount > 0, BountyError::ZeroAmount);
        let bounty = &ctx.accounts.bounty;
        require!(!bounty.is_paid, BountyError::AlreadyPaid);
        require!(
            Clock::get()?.unix_timestamp < bounty.deadline,
            BountyError::Expired
        );

        system_program::transfer(
            CpiContext::new(
                system_program::ID,
                Transfer {
                    from: ctx.accounts.contributor.to_account_info(),
                    to: ctx.accounts.bounty.to_account_info(),
                },
            ),
            amount,
        )?;
        let bounty = &mut ctx.accounts.bounty;
        bounty.total = bounty
            .total
            .checked_add(amount)
            .ok_or(BountyError::Overflow)?;
        let contribution = &mut ctx.accounts.contribution;
        contribution.amount = contribution
            .amount
            .checked_add(amount)
            .ok_or(BountyError::Overflow)?;
        contribution.bump = ctx.bumps.contribution;
        Ok(())
    }

    /// Pays the whole bounty to its payee once the attested grade reaches the target,
    /// before the deadline. Anyone may call it.
    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let bounty = &mut ctx.accounts.bounty;
        require!(!bounty.is_paid, BountyError::AlreadyPaid);
        require!(now < bounty.deadline, BountyError::Expired);
        require!(bounty.total > 0, BountyError::ZeroAmount);
        require!(
            grade(&ctx.accounts.attestation, &bounty.mint, now)? >= bounty.target,
            BountyError::GradeNotMet
        );

        let amount = bounty.total;
        bounty.total = 0;
        bounty.is_paid = true;
        bounty.sub_lamports(amount)?;
        ctx.accounts.payee.add_lamports(amount)?;
        Ok(())
    }

    /// Returns a contribution, and its account's rent, once an unpaid bounty's deadline passes.
    pub fn refund(ctx: Context<Refund>) -> Result<()> {
        let bounty = &mut ctx.accounts.bounty;
        require!(!bounty.is_paid, BountyError::AlreadyPaid);
        require!(
            Clock::get()?.unix_timestamp >= bounty.deadline,
            BountyError::NotExpired
        );

        let amount = ctx.accounts.contribution.amount;
        bounty.total = bounty
            .total
            .checked_sub(amount)
            .ok_or(BountyError::Overflow)?;
        bounty.sub_lamports(amount)?;
        ctx.accounts.contributor.add_lamports(amount)?;
        Ok(())
    }
}

#[account]
#[derive(InitSpace)]
pub struct Bounty {
    /// First, so clients can list a token's bounties with one memcmp filter.
    pub mint: Pubkey,
    pub payee: Pubkey,
    /// A rank in `GRADES`.
    pub target: u8,
    /// Unix time: claims stop and refunds start.
    pub deadline: i64,
    /// Lamports contributed and not refunded. The account holds them on top of its rent.
    pub total: u64,
    pub is_paid: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Contribution {
    pub amount: u64,
    pub bump: u8,
}

/// A bounty is keyed by everything it promises, so nobody can take a key another holder
/// would use, and holders who agree on terms pool into one bounty.
#[derive(Accounts)]
#[instruction(mint: Pubkey, payee: Pubkey, target: u8, deadline: i64)]
pub struct Open<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    /// CHECK: `grade` checks it is the NotchX attestation of `mint`.
    pub attestation: UncheckedAccount<'info>,
    #[account(
        init,
        payer = creator,
        space = 8 + Bounty::INIT_SPACE,
        seeds = [
            BOUNTY_SEED,
            mint.as_ref(),
            payee.as_ref(),
            &[target],
            &deadline.to_le_bytes(),
        ],
        bump
    )]
    pub bounty: Account<'info, Bounty>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Fund<'info> {
    #[account(mut)]
    pub contributor: Signer<'info>,
    #[account(mut)]
    pub bounty: Account<'info, Bounty>,
    #[account(
        init_if_needed,
        payer = contributor,
        space = 8 + Contribution::INIT_SPACE,
        seeds = [CONTRIBUTION_SEED, bounty.key().as_ref(), contributor.key().as_ref()],
        bump
    )]
    pub contribution: Account<'info, Contribution>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    #[account(mut, has_one = payee)]
    pub bounty: Account<'info, Bounty>,
    /// CHECK: `grade` checks it is the NotchX attestation of the bounty's mint.
    pub attestation: UncheckedAccount<'info>,
    /// CHECK: the bounty's own payee (`has_one`); it only receives lamports.
    #[account(mut)]
    pub payee: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Refund<'info> {
    #[account(mut)]
    pub contributor: Signer<'info>,
    #[account(mut)]
    pub bounty: Account<'info, Bounty>,
    #[account(
        mut,
        close = contributor,
        seeds = [CONTRIBUTION_SEED, bounty.key().as_ref(), contributor.key().as_ref()],
        bump = contribution.bump
    )]
    pub contribution: Account<'info, Contribution>,
}

#[error_code]
pub enum BountyError {
    #[msg("The account is not a current NotchX attestation of this mint")]
    BadAttestation,
    #[msg("The target must be a grade")]
    BadTarget,
    #[msg("The deadline must be in the future and at most 90 days away")]
    BadDeadline,
    #[msg("The token already has the target grade")]
    GradeAlreadyMet,
    #[msg("The token does not have the target grade yet")]
    GradeNotMet,
    #[msg("The amount must be above zero")]
    ZeroAmount,
    #[msg("The bounty is already paid")]
    AlreadyPaid,
    #[msg("The bounty's deadline has passed")]
    Expired,
    #[msg("The bounty's deadline has not passed yet")]
    NotExpired,
    #[msg("Arithmetic overflow")]
    Overflow,
}

/// The rank of the grade in the unexpired NotchX attestation of `mint`. SAS owns the
/// account and only the credential's signers write under it, so its fields are trusted
/// once they name the NotchX credential, schema and mint.
fn grade(attestation: &AccountInfo, mint: &Pubkey, now: i64) -> Result<u8> {
    require_keys_eq!(*attestation.owner, SAS_PROGRAM, BountyError::BadAttestation);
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
        BountyError::BadAttestation
    );

    let u32_at = |offset: usize| -> Result<usize> {
        let bytes: [u8; 4] = data
            .get(offset..offset + 4)
            .and_then(|bytes| bytes.try_into().ok())
            .ok_or(BountyError::BadAttestation)?;
        Ok(u32::from_le_bytes(bytes) as usize)
    };
    let fields = DATA_OFFSET + 4;
    let fields_end = fields + u32_at(DATA_OFFSET)?;
    // The expiry follows the data and the 32-byte signer.
    let expiry = data
        .get(fields_end + 32..fields_end + 40)
        .and_then(|bytes| bytes.try_into().ok())
        .map(i64::from_le_bytes)
        .ok_or(BountyError::BadAttestation)?;
    require!(now < expiry, BountyError::BadAttestation);

    // The schema's first field is the grade, a u32-prefixed string.
    let grade_start = fields + 4;
    let grade_end = grade_start + u32_at(fields)?;
    require!(grade_end <= fields_end, BountyError::BadAttestation);
    let grade = data
        .get(grade_start..grade_end)
        .ok_or(BountyError::BadAttestation)?;
    GRADES
        .iter()
        .position(|candidate| candidate.as_bytes() == grade)
        .and_then(|rank| u8::try_from(rank).ok())
        .ok_or_else(|| error!(BountyError::BadAttestation))
}
