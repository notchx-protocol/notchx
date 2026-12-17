use {
    anchor_lang::{
        prelude::{Clock, Pubkey},
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    litesvm::LiteSVM,
    notchx_receipts::{
        Receipt, GRADES, NOTCHX_CREDENTIAL, NOTCHX_SCHEMA, RECEIPT_SEED, SAS_PROGRAM,
    },
    solana_account::Account,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const SOL: u64 = 1_000_000_000;
const NOW: i64 = 1_800_000_000;
/// The indexer sets attestations to expire three hours after their run.
const FRESH: i64 = NOW + 3 * 60 * 60;
const RUN_ID: u32 = 30;

// Anchor numbers custom errors from 6000, in declaration order.
const BAD_ATTESTATION: u32 = 6000;
const WRONG_DAY: u32 = 6001;
const BAD_EXIT: u32 = 6002;
const DAY: i64 = 86_400;

struct Env {
    svm: LiteSVM,
    mint: Pubkey,
    attestation: Pubkey,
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
    fields.extend(RUN_ID.to_le_bytes());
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
        "/../deploy/notchx_receipts.so"
    ));
    svm.add_program(notchx_receipts::id(), bytes).unwrap();
    set_time(&mut svm, NOW);
    let mut env = Env {
        svm,
        mint: Pubkey::new_unique(),
        attestation: Pubkey::new_unique(),
        alice: Keypair::new(),
        bob: Keypair::new(),
    };
    for user in [env.alice.pubkey(), env.bob.pubkey()] {
        env.svm.airdrop(&user, 10 * SOL).unwrap();
    }
    set_grade(&mut env, "CCC");
    env
}

/// Today's UTC day on the test validator's clock.
fn today(env: &Env) -> u32 {
    let clock: Clock = env.svm.get_sysvar();
    u32::try_from(clock.unix_timestamp / DAY).unwrap()
}

fn receipt_address(env: &Env, caller: &Pubkey, day: u32) -> Pubkey {
    let day = day.to_le_bytes();
    let seeds: &[&[u8]] = &[RECEIPT_SEED, env.mint.as_ref(), caller.as_ref(), &day];
    Pubkey::find_program_address(seeds, &notchx_receipts::id()).0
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

fn assert_error<T>(result: Result<T, String>, code: u32) {
    let error = result.err().expect("the transaction should fail");
    assert!(
        error.contains(&format!("Custom({code})")),
        "expected {code}, got {error}"
    );
}

fn post(env: &mut Env, caller: &Keypair) -> Result<Receipt, String> {
    let day = today(env);
    post_on(env, caller, day)
}

fn post_on(env: &mut Env, caller: &Keypair, day: u32) -> Result<Receipt, String> {
    let receipt = receipt_address(env, &caller.pubkey(), day);
    let instruction = Instruction {
        program_id: notchx_receipts::id(),
        accounts: notchx_receipts::accounts::Post {
            caller: caller.pubkey(),
            attestation: env.attestation,
            receipt,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
        data: notchx_receipts::instruction::Post {
            mint: env.mint,
            day,
        }
        .data(),
    };
    send_post(env, instruction, caller, receipt)
}

fn post_with_exits(
    env: &mut Env,
    caller: &Keypair,
    take_profit_bps: u16,
    stop_loss_bps: u16,
) -> Result<Receipt, String> {
    let day = today(env);
    let receipt = receipt_address(env, &caller.pubkey(), day);
    let instruction = Instruction {
        program_id: notchx_receipts::id(),
        accounts: notchx_receipts::accounts::Post {
            caller: caller.pubkey(),
            attestation: env.attestation,
            receipt,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
        data: notchx_receipts::instruction::PostWithExits {
            mint: env.mint,
            day,
            take_profit_bps,
            stop_loss_bps,
        }
        .data(),
    };
    send_post(env, instruction, caller, receipt)
}

fn send_post(
    env: &mut Env,
    instruction: Instruction,
    caller: &Keypair,
    receipt: Pubkey,
) -> Result<Receipt, String> {
    send(&mut env.svm, instruction, caller)?;
    let account = env.svm.get_account(&receipt).unwrap();
    assert_eq!(account.data.len(), RECEIPT_SIZE);
    Ok(Receipt::try_deserialize(&mut account.data.as_slice()).unwrap())
}

/// Discriminator, mint, caller, grade, run id, posting time, bump and the two exits.
const RECEIPT_SIZE: usize = 8 + 32 + 32 + 1 + 4 + 8 + 1 + 2 + 2;

#[test]
fn stamps_the_receipt_with_the_grade_and_run_of_the_day() {
    let mut env = setup();
    let alice = env.alice.insecure_clone();
    let receipt = post(&mut env, &alice).unwrap();
    assert_eq!(receipt.mint, env.mint);
    assert_eq!(receipt.caller, alice.pubkey());
    assert_eq!(receipt.grade, rank("CCC"));
    assert_eq!(receipt.run_id, RUN_ID);
    assert_eq!(receipt.posted_at, NOW);
    assert_eq!((receipt.take_profit_bps, receipt.stop_loss_bps), (0, 0));
}

#[test]
fn fixes_the_exits_with_the_receipt() {
    let mut env = setup();
    let alice = env.alice.insecure_clone();
    let receipt = post_with_exits(&mut env, &alice, 5_000, 2_500).unwrap();
    assert_eq!(
        (receipt.take_profit_bps, receipt.stop_loss_bps),
        (5_000, 2_500)
    );
    assert_eq!(receipt.grade, rank("CCC"));
    // The exits are part of the call: a second post that day, with other exits, fails.
    assert!(post_with_exits(&mut env, &alice, 10_000, 1_000).is_err());
}

#[test]
fn takes_exits_from_one_percent_up_to_their_limits_or_none() {
    let mut env = setup();
    for (take_profit, stop_loss) in [(50, 0), (0, 99), (50_001, 0), (0, 9_901), (0, 10_000)] {
        let alice = env.alice.insecure_clone();
        assert_error(
            post_with_exits(&mut env, &alice, take_profit, stop_loss),
            BAD_EXIT,
        );
    }
    let alice = env.alice.insecure_clone();
    assert!(post_with_exits(&mut env, &alice, 50_000, 9_900).is_ok());
    let bob = env.bob.insecure_clone();
    let receipt = post_with_exits(&mut env, &bob, 100, 0).unwrap();
    assert_eq!((receipt.take_profit_bps, receipt.stop_loss_bps), (100, 0));
}

/// The receipt address is public, so anyone can send it lamports first. Anchor's init then takes
/// the CreateAccountAllowPrefund path (SIMD-0312, active on devnet and mainnet), so Alice still
/// posts and the stray lamports stay in her receipt.
#[test]
fn posts_even_when_someone_prefunds_the_receipt_address() {
    let mut env = setup();
    let alice = env.alice.insecure_clone();
    let receipt = receipt_address(&env, &alice.pubkey(), today(&env));
    let prefund = env.svm.minimum_balance_for_rent_exemption(0);
    env.svm.airdrop(&receipt, prefund).unwrap();

    assert_eq!(post(&mut env, &alice).unwrap().grade, rank("CCC"));
    let account = env.svm.get_account(&receipt).unwrap();
    assert_eq!(account.owner, notchx_receipts::id());
    assert_eq!(
        account.lamports,
        env.svm
            .minimum_balance_for_rent_exemption(account.data.len())
    );
}

#[test]
fn keeps_one_receipt_per_wallet_token_and_day_for_good() {
    let mut env = setup();
    let alice = env.alice.insecure_clone();
    let first_day = today(&env);
    post(&mut env, &alice).unwrap();

    // A better grade later that day does not let Alice post again at a better moment.
    set_grade(&mut env, "AA");
    assert!(post(&mut env, &alice).is_err());
    let bob = env.bob.insecure_clone();
    assert_eq!(post(&mut env, &bob).unwrap().grade, rank("AA"));

    // The next day is a new call, and the first receipt stays as it was.
    set_time(&mut env.svm, NOW + DAY);
    let mint = env.mint;
    set_attestation(
        &mut env,
        &Attestation {
            owner: SAS_PROGRAM,
            mint,
            credential: NOTCHX_CREDENTIAL,
            grade: "AA",
            expiry: FRESH + DAY,
        },
    );
    assert_eq!(post(&mut env, &alice).unwrap().posted_at, NOW + DAY);
    let first = receipt_address(&env, &alice.pubkey(), first_day);
    let account = env.svm.get_account(&first).unwrap();
    let kept = Receipt::try_deserialize(&mut account.data.as_slice()).unwrap();
    assert_eq!((kept.grade, kept.posted_at), (rank("CCC"), NOW));
}

#[test]
fn takes_only_today_as_the_day() {
    let mut env = setup();
    let alice = env.alice.insecure_clone();
    let day = today(&env);
    assert_error(post_on(&mut env, &alice, day + 1), WRONG_DAY);
    assert_error(post_on(&mut env, &alice, day - 1), WRONG_DAY);
    assert_eq!(post_on(&mut env, &alice, day).unwrap().posted_at, NOW);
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
        let alice = env.alice.insecure_clone();
        assert_error(post(&mut env, &alice), BAD_ATTESTATION);
    }
}
