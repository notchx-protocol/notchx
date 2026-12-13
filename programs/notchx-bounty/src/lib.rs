//! Grade calls: holders take a side on whether a token's NotchX grade reaches a target
//! before a deadline. Backers say it will, doubters say it will not, and the winning side
//! splits the pot. When the grade gets there, the token's team earns a cut of the pot, so
//! a call is also a bounty for the team.
//!
//! The grade comes from the NotchX attestation of the mint on the Solana Attestation
//! Service, which the NotchX indexer replaces every hourly run. The program reads that
//! account itself, so nobody decides a call.

use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

declare_id!("Dind1YHHyvyzU2diGYZnses2QsPffnGihi6zY5Ph9Hvx");

pub const SAS_PROGRAM: Pubkey = pubkey!("22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG");
/// The NotchX credential and its grade schema on devnet, as the indexer created them.
pub const NOTCHX_CREDENTIAL: Pubkey = pubkey!("CF7U6aEtS5oLAmEkLqjr2HsCkQn5hpjV97Du7EYstVXi");
pub const NOTCHX_SCHEMA: Pubkey = pubkey!("ACUG6gCp4ZEiroBihrUzXXpbP7fj1V8FNtTNxFwq6sxG");

/// Grades from worst to best: a grade's index is its rank.
pub const GRADES: [&str; 10] = ["D", "C", "CC", "CCC", "B", "BB", "BBB", "A", "AA", "AAA"];

/// The latest deadline a call may set, from when it opens.
pub const MAX_DURATION_SECONDS: i64 = 90 * 24 * 60 * 60;

/// The team's cut of the pot when the grade reaches the target, in basis points.
pub const TEAM_CUT_BPS: u64 = 1_000;

pub const CALL_SEED: &[u8] = b"call";
pub const POSITION_SEED: &[u8] = b"position";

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

    /// Opens a call on whether the grade of `mint` reaches `target`, a rank in `GRADES`,
    /// before `deadline`. The grade must be below the target today. `payee` is the team's
    /// wallet, which earns the cut.
    pub fn open(
        ctx: Context<Open>,
        mint: Pubkey,
        payee: Pubkey,
        target: u8,
        deadline: i64,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(usize::from(target) < GRADES.len(), CallError::BadTarget);
        require!(
            deadline > now && deadline <= now + MAX_DURATION_SECONDS,
            CallError::BadDeadline
        );
        require!(
            grade(&ctx.accounts.attestation, &mint, now)? < target,
            CallError::GradeAlreadyMet
        );
        ctx.accounts.call.set_inner(Call {
            mint,
            payee,
            target,
            deadline,
            backed: 0,
            doubted: 0,
            outcome: Outcome::Open,
            bump: ctx.bumps.call,
        });
        Ok(())
    }

    /// Stakes lamports on one side of an open call. Staking stops at the deadline, and
    /// while the attested grade meets the target, when the outcome is no longer a call.
    pub fn stake(ctx: Context<Stake>, amount: u64, is_back: bool) -> Result<()> {
        require!(amount > 0, CallError::ZeroAmount);
        let now = Clock::get()?.unix_timestamp;
        let call = &ctx.accounts.call;
        require!(call.outcome == Outcome::Open, CallError::Settled);
        require!(now < call.deadline, CallError::Expired);
        require!(
            grade(&ctx.accounts.attestation, &call.mint, now)? < call.target,
            CallError::GradeAlreadyMet
        );

        system_program::transfer(
            CpiContext::new(
                system_program::ID,
                Transfer {
                    from: ctx.accounts.owner.to_account_info(),
                    to: ctx.accounts.call.to_account_info(),
                },
            ),
            amount,
        )?;
        let call = &mut ctx.accounts.call;
        let position = &mut ctx.accounts.position;
        let (pool, mine) = if is_back {
            (&mut call.backed, &mut position.backed)
        } else {
            (&mut call.doubted, &mut position.doubted)
        };
        *pool = pool.checked_add(amount).ok_or(CallError::Overflow)?;
        *mine = mine.checked_add(amount).ok_or(CallError::Overflow)?;
        position.bump = ctx.bumps.position;
        Ok(())
    }

    /// Decides a call: backers win once the attested grade meets the target before the
    /// deadline, and the team takes its cut; doubters win once the deadline passes. If the
    /// winning side is empty, the call is void and everyone takes their stake back.
    /// Anyone may call it.
    pub fn settle(ctx: Context<Settle>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let call = &mut ctx.accounts.call;
        require!(call.outcome == Outcome::Open, CallError::Settled);
        let is_hit = now < call.deadline;
        if is_hit {
            require!(
                grade(&ctx.accounts.attestation, &call.mint, now)? >= call.target,
                CallError::GradeNotMet
            );
        }
        let winners = if is_hit { call.backed } else { call.doubted };
        call.outcome = match (winners, is_hit) {
            (0, _) => Outcome::Void,
            (_, true) => Outcome::Backed,
            (_, false) => Outcome::Doubted,
        };
        if call.outcome == Outcome::Backed {
            let cut = call.team_cut()?;
            call.sub_lamports(cut)?;
            ctx.accounts.payee.add_lamports(cut)?;
        }
        Ok(())
    }

    /// Pays a settled position its share, which is nothing on the losing side, and closes
    /// it, returning its rent.
    pub fn collect(ctx: Context<Collect>) -> Result<()> {
        let payout = ctx.accounts.call.payout(&ctx.accounts.position)?;
        ctx.accounts.call.sub_lamports(payout)?;
        ctx.accounts.owner.add_lamports(payout)?;
        Ok(())
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum Outcome {
    Open,
    /// The grade reached the target in time: backers won.
    Backed,
    /// The deadline passed first: doubters won.
    Doubted,
    /// Nobody was on the winning side: every stake goes back.
    Void,
}

#[account]
#[derive(InitSpace)]
pub struct Call {
    /// First, so clients can list a token's calls with one memcmp filter.
    pub mint: Pubkey,
    /// The team's wallet, paid the cut when backers win.
    pub payee: Pubkey,
    /// A rank in `GRADES`.
    pub target: u8,
    /// Unix time: staking stops and doubters win if the call is still open.
    pub deadline: i64,
    /// Lamports staked on each side. The account holds them on top of its rent.
    pub backed: u64,
    pub doubted: u64,
    pub outcome: Outcome,
    pub bump: u8,
}

impl Call {
    fn pot(&self) -> Result<u64> {
        Ok(self
            .backed
            .checked_add(self.doubted)
            .ok_or(CallError::Overflow)?)
    }

    fn team_cut(&self) -> Result<u64> {
        share(self.pot()?, TEAM_CUT_BPS, 10_000)
    }

    /// What a position takes from the call once it is settled.
    fn payout(&self, position: &Position) -> Result<u64> {
        match self.outcome {
            Outcome::Open => err!(CallError::NotSettled),
            Outcome::Void => Ok(position
                .backed
                .checked_add(position.doubted)
                .ok_or(CallError::Overflow)?),
            Outcome::Backed => share(self.pot()? - self.team_cut()?, position.backed, self.backed),
            Outcome::Doubted => share(self.pot()?, position.doubted, self.doubted),
        }
    }
}

/// `amount * part / whole`, rounded down, so the call never pays out more than it holds.
fn share(amount: u64, part: u64, whole: u64) -> Result<u64> {
    let value = u128::from(amount) * u128::from(part) / u128::from(whole);
    Ok(u64::try_from(value).map_err(|_| CallError::Overflow)?)
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub backed: u64,
    pub doubted: u64,
    pub bump: u8,
}

/// A call is keyed by everything it promises, so nobody can take a key another holder
/// would use, and holders who agree on terms meet in one call.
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
        space = 8 + Call::INIT_SPACE,
        seeds = [
            CALL_SEED,
            mint.as_ref(),
            payee.as_ref(),
            &[target],
            &deadline.to_le_bytes(),
        ],
        bump
    )]
    pub call: Account<'info, Call>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Stake<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut)]
    pub call: Account<'info, Call>,
    /// CHECK: `grade` checks it is the NotchX attestation of the call's mint.
    pub attestation: UncheckedAccount<'info>,
    #[account(
        init_if_needed,
        payer = owner,
        space = 8 + Position::INIT_SPACE,
        seeds = [POSITION_SEED, call.key().as_ref(), owner.key().as_ref()],
        bump
    )]
    pub position: Account<'info, Position>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Settle<'info> {
    #[account(mut, has_one = payee)]
    pub call: Account<'info, Call>,
    /// CHECK: `grade` checks it is the NotchX attestation of the call's mint. After the
    /// deadline it is not read.
    pub attestation: UncheckedAccount<'info>,
    /// CHECK: the call's own payee (`has_one`); it only receives lamports.
    #[account(mut)]
    pub payee: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Collect<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut)]
    pub call: Account<'info, Call>,
    #[account(
        mut,
        close = owner,
        seeds = [POSITION_SEED, call.key().as_ref(), owner.key().as_ref()],
        bump = position.bump
    )]
    pub position: Account<'info, Position>,
}

#[error_code]
pub enum CallError {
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
    #[msg("The call is already settled")]
    Settled,
    #[msg("The call's deadline has passed")]
    Expired,
    #[msg("The call is not settled yet")]
    NotSettled,
    #[msg("Arithmetic overflow")]
    Overflow,
}

/// The rank of the grade in the unexpired NotchX attestation of `mint`. SAS owns the
/// account and only the credential's signers write under it, so its fields are trusted
/// once they name the NotchX credential, schema and mint.
fn grade(attestation: &AccountInfo, mint: &Pubkey, now: i64) -> Result<u8> {
    require_keys_eq!(*attestation.owner, SAS_PROGRAM, CallError::BadAttestation);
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
        CallError::BadAttestation
    );

    let u32_at = |offset: usize| -> Result<usize> {
        let bytes: [u8; 4] = data
            .get(offset..offset + 4)
            .and_then(|bytes| bytes.try_into().ok())
            .ok_or(CallError::BadAttestation)?;
        Ok(u32::from_le_bytes(bytes) as usize)
    };
    let fields = DATA_OFFSET + 4;
    let fields_end = fields + u32_at(DATA_OFFSET)?;
    // The expiry follows the data and the 32-byte signer.
    let expiry = data
        .get(fields_end + 32..fields_end + 40)
        .and_then(|bytes| bytes.try_into().ok())
        .map(i64::from_le_bytes)
        .ok_or(CallError::BadAttestation)?;
    require!(now < expiry, CallError::BadAttestation);

    // The schema's first field is the grade, a u32-prefixed string.
    let grade_start = fields + 4;
    let grade_end = grade_start + u32_at(fields)?;
    require!(grade_end <= fields_end, CallError::BadAttestation);
    let grade = data
        .get(grade_start..grade_end)
        .ok_or(CallError::BadAttestation)?;
    GRADES
        .iter()
        .position(|candidate| candidate.as_bytes() == grade)
        .and_then(|rank| u8::try_from(rank).ok())
        .ok_or_else(|| error!(CallError::BadAttestation))
}
