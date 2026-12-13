use {
    anchor_lang::{
        prelude::{Clock, Pubkey},
        solana_program::{instruction::Instruction, system_program},
        InstructionData, ToAccountMetas,
    },
    litesvm::LiteSVM,
    notchx_bounty::{
        BOUNTY_SEED, CONTRIBUTION_SEED, GRADES, MAX_DURATION_SECONDS, NOTCHX_CREDENTIAL,
        NOTCHX_SCHEMA, SAS_PROGRAM,
    },
    solana_account::Account,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const SOL: u64 = 1_000_000_000;
const NOW: i64 = 1_800_000_000;
const DEADLINE: i64 = NOW + 7 * 24 * 60 * 60;
/// The indexer sets attestations to expire three hours after their run.
const FRESH: i64 = NOW + 3 * 60 * 60;

// Anchor numbers custom errors from 6000, in declaration order.
const BAD_ATTESTATION: u32 = 6000;
const BAD_TARGET: u32 = 6001;
const BAD_DEADLINE: u32 = 6002;
const GRADE_ALREADY_MET: u32 = 6003;
const GRADE_NOT_MET: u32 = 6004;
const ALREADY_PAID: u32 = 6006;
const EXPIRED: u32 = 6007;
const NOT_EXPIRED: u32 = 6008;

struct Env {
    svm: LiteSVM,
    mint: Pubkey,
    attestation: Pubkey,
    team: Pubkey,
    alice: Keypair,
    bob: Keypair,
}

fn rank(grade: &str) -> u8 {
    GRADES
        .iter()
        .position(|candidate| *candidate == grade)
        .unwrap() as u8
}

/// A SAS attestation account, laid out as the NotchX indexer writes it.
struct Attestation<'a> {
    owner: Pubkey,
    mint: Pubkey,
    credential: Pubkey,
    grade: &'a str,
    expiry: i64,
}

fn set_attestation(env: &mut Env, attestation: &Attestation) {
    let mut fields = Vec::new();
    fields.extend((attestation.grade.len() as u32).to_le_bytes());
    fields.extend(attestation.grade.as_bytes());
    fields.extend(693u16.to_le_bytes());
    fields.extend(30u32.to_le_bytes());
    fields.extend(32u32.to_le_bytes());
    fields.extend([7u8; 32]);
    fields.extend(9u32.to_le_bytes());
    fields.extend(b"notchx-v1");

    let mut data = vec![2u8];
    data.extend(attestation.mint.as_ref());
    data.extend(attestation.credential.as_ref());
    data.extend(NOTCHX_SCHEMA.as_ref());
    data.extend((fields.len() as u32).to_le_bytes());
    data.extend(fields);
    data.extend(Pubkey::new_unique().as_ref());
    data.extend(attestation.expiry.to_le_bytes());
    data.extend(Pubkey::default().as_ref());

    let account = Account {
        lamports: SOL,
        data,
        owner: attestation.owner,
        executable: false,
        rent_epoch: 0,
    };
    env.svm.set_account(env.attestation, account).unwrap();
}

/// The current NotchX attestation of the environment's mint, with the given grade.
fn set_grade(env: &mut Env, grade: &str) {
    let mint = env.mint;
    set_attestation(
        env,
        &Attestation {
            owner: SAS_PROGRAM,
            mint,
            credential: NOTCHX_CREDENTIAL,
            grade,
            expiry: FRESH,
        },
    );
}

fn set_time(svm: &mut LiteSVM, unix_timestamp: i64) {
    let mut clock: Clock = svm.get_sysvar();
    clock.unix_timestamp = unix_timestamp;
    svm.set_sysvar(&clock);
}

fn setup() -> Env {
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(
        env!("CARGO_TARGET_TMPDIR"),
        "/../deploy/notchx_bounty.so"
    ));
    svm.add_program(notchx_bounty::id(), bytes).unwrap();
    set_time(&mut svm, NOW);
    let mut env = Env {
        svm,
        mint: Pubkey::new_unique(),
        attestation: Pubkey::new_unique(),
        team: Pubkey::new_unique(),
        alice: Keypair::new(),
        bob: Keypair::new(),
    };
    for user in [env.alice.pubkey(), env.bob.pubkey()] {
        env.svm.airdrop(&user, 10 * SOL).unwrap();
    }
    set_grade(&mut env, "CCC");
    env
}

fn bounty_address(env: &Env, target: u8, deadline: i64) -> Pubkey {
    let seeds: &[&[u8]] = &[
        BOUNTY_SEED,
        env.mint.as_ref(),
        env.team.as_ref(),
        &[target],
        &deadline.to_le_bytes(),
    ];
    Pubkey::find_program_address(seeds, &notchx_bounty::id()).0
}

fn contribution_address(bounty: &Pubkey, contributor: &Pubkey) -> Pubkey {
    let seeds: &[&[u8]] = &[CONTRIBUTION_SEED, bounty.as_ref(), contributor.as_ref()];
    Pubkey::find_program_address(seeds, &notchx_bounty::id()).0
}

/// Sends one instruction paid by `payer`; on failure, returns the transaction error as text.
fn send(svm: &mut LiteSVM, instruction: Instruction, payer: &Keypair) -> Result<(), String> {
    let blockhash = svm.latest_blockhash();
    let message = Message::new_with_blockhash(&[instruction], Some(&payer.pubkey()), &blockhash);
    let transaction =
        VersionedTransaction::try_new(VersionedMessage::Legacy(message), &[payer]).unwrap();
    let result = svm
        .send_transaction(transaction)
        .map(|_| ())
        .map_err(|failed| format!("{:?}", failed.err));
    svm.expire_blockhash();
    result
}

fn assert_error<T: std::fmt::Debug>(result: Result<T, String>, code: u32) {
    let error = result.expect_err("the transaction should fail");
    assert!(
        error.contains(&format!("Custom({code})")),
        "expected {code}, got {error}"
    );
}

fn open(env: &mut Env, target: u8, deadline: i64) -> Result<Pubkey, String> {
    let bounty = bounty_address(env, target, deadline);
    let instruction = Instruction::new_with_bytes(
        notchx_bounty::id(),
        &notchx_bounty::instruction::Open {
            mint: env.mint,
            payee: env.team,
            target,
            deadline,
        }
        .data(),
        notchx_bounty::accounts::Open {
            creator: env.alice.pubkey(),
            attestation: env.attestation,
            bounty,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut env.svm, instruction, &env.alice).map(|()| bounty)
}

fn fund(env: &mut Env, bounty: Pubkey, contributor: &Keypair, amount: u64) -> Result<(), String> {
    let instruction = Instruction::new_with_bytes(
        notchx_bounty::id(),
        &notchx_bounty::instruction::Fund { amount }.data(),
        notchx_bounty::accounts::Fund {
            contributor: contributor.pubkey(),
            bounty,
            contribution: contribution_address(&bounty, &contributor.pubkey()),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut env.svm, instruction, contributor)
}

fn claim(env: &mut Env, bounty: Pubkey, caller: &Keypair) -> Result<(), String> {
    let instruction = Instruction::new_with_bytes(
        notchx_bounty::id(),
        &notchx_bounty::instruction::Claim {}.data(),
        notchx_bounty::accounts::Claim {
            bounty,
            attestation: env.attestation,
            payee: env.team,
        }
        .to_account_metas(None),
    );
    send(&mut env.svm, instruction, caller)
}

fn refund(env: &mut Env, bounty: Pubkey, contributor: &Keypair) -> Result<(), String> {
    let instruction = Instruction::new_with_bytes(
        notchx_bounty::id(),
        &notchx_bounty::instruction::Refund {}.data(),
        notchx_bounty::accounts::Refund {
            contributor: contributor.pubkey(),
            bounty,
            contribution: contribution_address(&bounty, &contributor.pubkey()),
        }
        .to_account_metas(None),
    );
    send(&mut env.svm, instruction, contributor)
}

fn balance(env: &Env, address: &Pubkey) -> u64 {
    env.svm.get_balance(address).unwrap_or(0)
}

#[test]
fn pays_the_team_once_the_grade_reaches_the_target() {
    let mut env = setup();
    let (alice, bob) = (env.alice.insecure_clone(), env.bob.insecure_clone());
    let bounty = open(&mut env, rank("AA"), DEADLINE).unwrap();
    fund(&mut env, bounty, &alice, SOL).unwrap();
    fund(&mut env, bounty, &bob, 2 * SOL).unwrap();

    assert_error(claim(&mut env, bounty, &bob), GRADE_NOT_MET);
    set_grade(&mut env, "A");
    assert_error(claim(&mut env, bounty, &bob), GRADE_NOT_MET);

    // Anyone may trigger the payout; it goes to the payee only.
    set_grade(&mut env, "AA");
    claim(&mut env, bounty, &bob).unwrap();
    assert_eq!(balance(&env, &env.team), 3 * SOL);

    assert_error(claim(&mut env, bounty, &bob), ALREADY_PAID);
    set_time(&mut env.svm, DEADLINE);
    assert_error(refund(&mut env, bounty, &alice), ALREADY_PAID);
}

#[test]
fn refunds_holders_when_the_deadline_passes_unpaid() {
    let mut env = setup();
    let (alice, bob) = (env.alice.insecure_clone(), env.bob.insecure_clone());
    let bounty = open(&mut env, rank("BBB"), DEADLINE).unwrap();
    let before = balance(&env, &alice.pubkey());
    fund(&mut env, bounty, &alice, SOL).unwrap();
    assert_error(refund(&mut env, bounty, &alice), NOT_EXPIRED);

    set_time(&mut env.svm, DEADLINE);
    assert_error(fund(&mut env, bounty, &bob, SOL), EXPIRED);
    let mint = env.mint;
    set_attestation(
        &mut env,
        &Attestation {
            owner: SAS_PROGRAM,
            mint,
            credential: NOTCHX_CREDENTIAL,
            grade: "AAA",
            expiry: DEADLINE + 60,
        },
    );
    assert_error(claim(&mut env, bounty, &bob), EXPIRED);

    refund(&mut env, bounty, &alice).unwrap();
    assert_eq!(
        balance(&env, &contribution_address(&bounty, &alice.pubkey())),
        0
    );
    // Back to where Alice started, less three fees: the early refund failed but still paid.
    assert_eq!(before - balance(&env, &alice.pubkey()), 3 * 5000);
}

#[test]
fn rejects_bounties_that_could_never_pay() {
    let mut env = setup();
    assert_error(open(&mut env, rank("AA"), NOW), BAD_DEADLINE);
    assert_error(
        open(&mut env, rank("AA"), NOW + MAX_DURATION_SECONDS + 1),
        BAD_DEADLINE,
    );
    assert_error(open(&mut env, GRADES.len() as u8, DEADLINE), BAD_TARGET);
    assert_error(open(&mut env, rank("CCC"), DEADLINE), GRADE_ALREADY_MET);
    assert_error(open(&mut env, rank("CC"), DEADLINE), GRADE_ALREADY_MET);
}

#[test]
fn reads_only_a_current_notchx_attestation_of_the_mint() {
    let mut env = setup();
    let mint = env.mint;
    let forged = [
        Attestation {
            owner: Pubkey::new_unique(),
            mint,
            credential: NOTCHX_CREDENTIAL,
            grade: "CCC",
            expiry: FRESH,
        },
        Attestation {
            owner: SAS_PROGRAM,
            mint,
            credential: Pubkey::new_unique(),
            grade: "CCC",
            expiry: FRESH,
        },
        Attestation {
            owner: SAS_PROGRAM,
            mint: Pubkey::new_unique(),
            credential: NOTCHX_CREDENTIAL,
            grade: "CCC",
            expiry: FRESH,
        },
        Attestation {
            owner: SAS_PROGRAM,
            mint,
            credential: NOTCHX_CREDENTIAL,
            grade: "CCC",
            expiry: NOW,
        },
        Attestation {
            owner: SAS_PROGRAM,
            mint,
            credential: NOTCHX_CREDENTIAL,
            grade: "Z",
            expiry: FRESH,
        },
    ];
    for attestation in &forged {
        set_attestation(&mut env, attestation);
        assert_error(open(&mut env, rank("AA"), DEADLINE), BAD_ATTESTATION);
    }

    set_grade(&mut env, "CCC");
    let bounty = open(&mut env, rank("AA"), DEADLINE).unwrap();
    let bob = env.bob.insecure_clone();
    fund(&mut env, bounty, &bob, SOL).unwrap();
    set_attestation(
        &mut env,
        &Attestation {
            owner: SAS_PROGRAM,
            mint,
            credential: NOTCHX_CREDENTIAL,
            grade: "AAA",
            expiry: NOW,
        },
    );
    assert_error(claim(&mut env, bounty, &bob), BAD_ATTESTATION);
}
