use {
    anchor_lang::{
        prelude::{Clock, Pubkey},
        solana_program::{instruction::Instruction, system_program},
        InstructionData, ToAccountMetas,
    },
    litesvm::LiteSVM,
    notchx_bounty::{
        CALL_SEED, GRADES, MAX_DURATION_SECONDS, NOTCHX_CREDENTIAL, NOTCHX_SCHEMA, POSITION_SEED,
        SAS_PROGRAM,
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
const SETTLED: u32 = 6006;
const EXPIRED: u32 = 6007;
const NOT_SETTLED: u32 = 6008;

struct Env {
    svm: LiteSVM,
    mint: Pubkey,
    attestation: Pubkey,
    team: Pubkey,
    alice: Keypair,
    bob: Keypair,
    carol: Keypair,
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
        carol: Keypair::new(),
    };
    for user in [env.alice.pubkey(), env.bob.pubkey(), env.carol.pubkey()] {
        env.svm.airdrop(&user, 10 * SOL).unwrap();
    }
    set_grade(&mut env, "CCC");
    env
}

fn call_address(env: &Env, target: u8, deadline: i64) -> Pubkey {
    let seeds: &[&[u8]] = &[
        CALL_SEED,
        env.mint.as_ref(),
        env.team.as_ref(),
        &[target],
        &deadline.to_le_bytes(),
    ];
    Pubkey::find_program_address(seeds, &notchx_bounty::id()).0
}

fn position_address(call: &Pubkey, owner: &Pubkey) -> Pubkey {
    let seeds: &[&[u8]] = &[POSITION_SEED, call.as_ref(), owner.as_ref()];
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
    let call = call_address(env, target, deadline);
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
            call,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut env.svm, instruction, &env.alice).map(|()| call)
}

fn stake(
    env: &mut Env,
    call: Pubkey,
    owner: &Keypair,
    amount: u64,
    is_back: bool,
) -> Result<(), String> {
    let instruction = Instruction::new_with_bytes(
        notchx_bounty::id(),
        &notchx_bounty::instruction::Stake { amount, is_back }.data(),
        notchx_bounty::accounts::Stake {
            owner: owner.pubkey(),
            call,
            attestation: env.attestation,
            position: position_address(&call, &owner.pubkey()),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut env.svm, instruction, owner)
}

fn settle(env: &mut Env, call: Pubkey, caller: &Keypair) -> Result<(), String> {
    let instruction = Instruction::new_with_bytes(
        notchx_bounty::id(),
        &notchx_bounty::instruction::Settle {}.data(),
        notchx_bounty::accounts::Settle {
            call,
            attestation: env.attestation,
            payee: env.team,
        }
        .to_account_metas(None),
    );
    send(&mut env.svm, instruction, caller)
}

/// Collects a position and returns what it paid, less the fee and its rent.
fn collect(env: &mut Env, call: Pubkey, owner: &Keypair) -> Result<u64, String> {
    let position = position_address(&call, &owner.pubkey());
    let before = balance(env, &owner.pubkey()) + balance(env, &position);
    let instruction = Instruction::new_with_bytes(
        notchx_bounty::id(),
        &notchx_bounty::instruction::Collect {}.data(),
        notchx_bounty::accounts::Collect {
            owner: owner.pubkey(),
            call,
            position,
        }
        .to_account_metas(None),
    );
    send(&mut env.svm, instruction, owner)?;
    assert_eq!(balance(env, &position), 0, "the position closes");
    Ok(balance(env, &owner.pubkey()) + FEE - before)
}

const FEE: u64 = 5000;

fn balance(env: &Env, address: &Pubkey) -> u64 {
    env.svm.get_balance(address).unwrap_or(0)
}

#[test]
fn backers_win_and_the_team_takes_its_cut_when_the_grade_gets_there() {
    let mut env = setup();
    let (alice, bob, carol) = (
        env.alice.insecure_clone(),
        env.bob.insecure_clone(),
        env.carol.insecure_clone(),
    );
    let call = open(&mut env, rank("AA"), DEADLINE).unwrap();
    stake(&mut env, call, &alice, SOL, true).unwrap();
    stake(&mut env, call, &bob, 2 * SOL, true).unwrap();
    stake(&mut env, call, &carol, SOL, false).unwrap();

    assert_error(settle(&mut env, call, &carol), GRADE_NOT_MET);
    assert_error(collect(&mut env, call, &alice), NOT_SETTLED);
    set_grade(&mut env, "A");
    assert_error(settle(&mut env, call, &carol), GRADE_NOT_MET);

    // Once the grade is there, the outcome is known: nobody may join either side.
    set_grade(&mut env, "AA");
    assert_error(stake(&mut env, call, &bob, SOL, true), GRADE_ALREADY_MET);
    assert_error(stake(&mut env, call, &bob, SOL, false), GRADE_ALREADY_MET);

    // Anyone may settle. The team takes 10% of the 4 SOL pot; backers split the rest.
    settle(&mut env, call, &carol).unwrap();
    assert_eq!(balance(&env, &env.team), 4 * SOL / 10);
    assert_eq!(collect(&mut env, call, &alice), Ok(1_200_000_000));
    assert_eq!(collect(&mut env, call, &bob), Ok(2_400_000_000));
    assert_eq!(collect(&mut env, call, &carol), Ok(0));

    assert_error(settle(&mut env, call, &carol), SETTLED);
    assert_error(stake(&mut env, call, &carol, SOL, false), SETTLED);
}

#[test]
fn doubters_win_when_the_deadline_passes_first() {
    let mut env = setup();
    let (alice, bob, carol) = (
        env.alice.insecure_clone(),
        env.bob.insecure_clone(),
        env.carol.insecure_clone(),
    );
    let call = open(&mut env, rank("BBB"), DEADLINE).unwrap();
    stake(&mut env, call, &alice, SOL, true).unwrap();
    stake(&mut env, call, &carol, SOL / 2, false).unwrap();
    stake(&mut env, call, &bob, 3 * SOL / 2, false).unwrap();

    set_time(&mut env.svm, DEADLINE);
    assert_error(stake(&mut env, call, &alice, SOL, true), EXPIRED);
    // A grade that arrives after the deadline is too late.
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
    settle(&mut env, call, &alice).unwrap();
    assert_eq!(balance(&env, &env.team), 0);
    assert_eq!(collect(&mut env, call, &carol), Ok(750_000_000));
    assert_eq!(collect(&mut env, call, &bob), Ok(2_250_000_000));
    assert_eq!(collect(&mut env, call, &alice), Ok(0));
}

#[test]
fn returns_every_stake_when_the_winning_side_is_empty() {
    let mut env = setup();
    let (alice, bob) = (env.alice.insecure_clone(), env.bob.insecure_clone());
    let call = open(&mut env, rank("BBB"), DEADLINE).unwrap();
    let lonely = open(&mut env, rank("A"), DEADLINE).unwrap();
    stake(&mut env, call, &alice, SOL, true).unwrap();
    stake(&mut env, call, &alice, SOL, false).unwrap();
    stake(&mut env, call, &bob, SOL, true).unwrap();
    stake(&mut env, lonely, &bob, SOL, true).unwrap();

    set_time(&mut env.svm, DEADLINE);
    // Alice also doubted, the only doubter, so she takes the whole 3 SOL pot.
    settle(&mut env, call, &bob).unwrap();
    assert_eq!(collect(&mut env, call, &alice), Ok(3 * SOL));
    assert_eq!(collect(&mut env, call, &bob), Ok(0));

    // Nobody doubted this one, so the call is void and Bob takes his stake back.
    settle(&mut env, lonely, &bob).unwrap();
    assert_eq!(collect(&mut env, lonely, &bob), Ok(SOL));
}

#[test]
fn rejects_calls_that_could_never_settle() {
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
    let call = open(&mut env, rank("AA"), DEADLINE).unwrap();
    let bob = env.bob.insecure_clone();
    stake(&mut env, call, &bob, SOL, true).unwrap();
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
    assert_error(settle(&mut env, call, &bob), BAD_ATTESTATION);
    assert_error(stake(&mut env, call, &bob, SOL, false), BAD_ATTESTATION);
}
