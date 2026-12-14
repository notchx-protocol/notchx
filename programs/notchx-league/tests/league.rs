use {
    anchor_lang::{
        prelude::{Clock, Pubkey},
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    litesvm::LiteSVM,
    notchx_league::{Entry, Season, Status, ADMIN, ENTRY_SEED, SEASON_SEED, SETTLE_WINDOW},
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const SOL: u64 = 1_000_000_000;
const FEE: u64 = SOL / 20;
const STARTS: i64 = 1_800_000_000;
const ENDS: i64 = STARTS + 24 * 60 * 60;
const SEASON_ID: u32 = 7;
/// 10% to NotchX, 90% to the winner.
const FEE_BPS: u16 = 1_000;

// Anchor numbers custom errors from 6000, in declaration order.
const NOT_ADMIN: u32 = 6000;
const BAD_SEASON: u32 = 6001;
const SEASON_CLOSED: u32 = 6002;
const NOT_SETTLEABLE: u32 = 6003;
const NOT_REFUNDABLE: u32 = 6004;

struct Env {
    svm: LiteSVM,
    alice: Keypair,
    bob: Keypair,
}

/// Who signs: the NotchX wallet, whose key tests do not have, or a test wallet.
enum By<'a> {
    Admin,
    Wallet(&'a Keypair),
}

impl By<'_> {
    fn key(&self) -> Pubkey {
        match self {
            By::Admin => ADMIN,
            By::Wallet(keypair) => keypair.pubkey(),
        }
    }
}

fn set_time(svm: &mut LiteSVM, unix_timestamp: i64) {
    let mut clock: Clock = svm.get_sysvar();
    clock.unix_timestamp = unix_timestamp;
    svm.set_sysvar(&clock);
}

/// LiteSVM with the program loaded. Signature checks are off so tests can act as the NotchX
/// wallet; the program still sees which accounts signed.
fn setup() -> Env {
    let mut svm = LiteSVM::new().with_sigverify(false);
    let bytes = include_bytes!(concat!(
        env!("CARGO_TARGET_TMPDIR"),
        "/../deploy/notchx_league.so"
    ));
    svm.add_program(notchx_league::id(), bytes).unwrap();
    set_time(&mut svm, STARTS - 60);
    let mut env = Env {
        svm,
        alice: Keypair::new(),
        bob: Keypair::new(),
    };
    for user in [ADMIN, env.alice.pubkey(), env.bob.pubkey()] {
        env.svm.airdrop(&user, 10 * SOL).unwrap();
    }
    env
}

fn season_address(id: u32) -> Pubkey {
    Pubkey::find_program_address(&[SEASON_SEED, &id.to_le_bytes()], &notchx_league::id()).0
}

fn entry_address(season: &Pubkey, player: &Pubkey) -> Pubkey {
    let seeds: &[&[u8]] = &[ENTRY_SEED, season.as_ref(), player.as_ref()];
    Pubkey::find_program_address(seeds, &notchx_league::id()).0
}

/// Sends one instruction paid and signed by `by`; on failure, returns the error as text.
fn send(svm: &mut LiteSVM, instruction: Instruction, by: &By) -> Result<(), String> {
    let blockhash = svm.latest_blockhash();
    let message = Message::new_with_blockhash(&[instruction], Some(&by.key()), &blockhash);
    let message = VersionedMessage::Legacy(message);
    let transaction = match by {
        By::Wallet(keypair) => VersionedTransaction::try_new(message, &[*keypair]).unwrap(),
        By::Admin => VersionedTransaction {
            signatures: vec![
                Default::default();
                usize::from(message.header().num_required_signatures)
            ],
            message,
        },
    };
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

fn create(env: &mut Env, by: &By, entry_fee: u64, fee_bps: u16) -> Result<(), String> {
    let instruction = Instruction {
        program_id: notchx_league::id(),
        accounts: notchx_league::accounts::CreateSeason {
            admin: by.key(),
            season: season_address(SEASON_ID),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
        data: notchx_league::instruction::CreateSeason {
            id: SEASON_ID,
            entry_fee,
            starts_at: STARTS,
            ends_at: ENDS,
            fee_bps,
        }
        .data(),
    };
    send(&mut env.svm, instruction, by)
}

fn open_season(env: &mut Env) {
    create(env, &By::Admin, FEE, FEE_BPS).unwrap();
}

fn join(env: &mut Env, player: &Keypair) -> Result<(), String> {
    let season = season_address(SEASON_ID);
    let instruction = Instruction {
        program_id: notchx_league::id(),
        accounts: notchx_league::accounts::Join {
            player: player.pubkey(),
            season,
            entry: entry_address(&season, &player.pubkey()),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
        data: notchx_league::instruction::Join {}.data(),
    };
    send(&mut env.svm, instruction, &By::Wallet(player))
}

fn settle(env: &mut Env, by: &By, winner: &Pubkey) -> Result<(), String> {
    let season = season_address(SEASON_ID);
    let instruction = Instruction {
        program_id: notchx_league::id(),
        accounts: notchx_league::accounts::Settle {
            admin: by.key(),
            season,
            entry: entry_address(&season, winner),
            winner: *winner,
        }
        .to_account_metas(None),
        data: notchx_league::instruction::Settle {
            result_sha256: [9; 32],
        }
        .data(),
    };
    send(&mut env.svm, instruction, by)
}

fn cancel(env: &mut Env) -> Result<(), String> {
    let instruction = Instruction {
        program_id: notchx_league::id(),
        accounts: notchx_league::accounts::Cancel {
            admin: ADMIN,
            season: season_address(SEASON_ID),
        }
        .to_account_metas(None),
        data: notchx_league::instruction::Cancel {
            result_sha256: [4; 32],
        }
        .data(),
    };
    send(&mut env.svm, instruction, &By::Admin)
}

fn refund(env: &mut Env, player: &Keypair) -> Result<(), String> {
    let season = season_address(SEASON_ID);
    let instruction = Instruction {
        program_id: notchx_league::id(),
        accounts: notchx_league::accounts::Refund {
            player: player.pubkey(),
            season,
            entry: entry_address(&season, &player.pubkey()),
        }
        .to_account_metas(None),
        data: notchx_league::instruction::Refund {}.data(),
    };
    send(&mut env.svm, instruction, &By::Wallet(player))
}

fn season(env: &Env) -> Season {
    let account = env.svm.get_account(&season_address(SEASON_ID)).unwrap();
    Season::try_deserialize(&mut account.data.as_slice()).unwrap()
}

fn balance(env: &Env, key: &Pubkey) -> u64 {
    env.svm.get_balance(key).unwrap_or(0)
}

/// What a transaction costs its fee payer in LiteSVM: one signature.
const TX_FEE: u64 = 5_000;

#[test]
fn only_the_notchx_wallet_opens_a_sound_season() {
    let mut env = setup();
    let alice = env.alice.insecure_clone();
    assert_error(
        create(&mut env, &By::Wallet(&alice), FEE, FEE_BPS),
        NOT_ADMIN,
    );
    assert_error(create(&mut env, &By::Admin, 0, FEE_BPS), BAD_SEASON);
    assert_error(create(&mut env, &By::Admin, FEE, 2_001), BAD_SEASON);

    open_season(&mut env);
    let opened = season(&env);
    assert_eq!(opened.id, SEASON_ID);
    assert_eq!(opened.entry_fee, FEE);
    assert!(opened.status == Status::Open);
    assert_eq!(opened.pot, 0);
}

#[test]
fn takes_one_entry_per_wallet_until_the_season_ends() {
    let mut env = setup();
    open_season(&mut env);
    let (alice, bob) = (env.alice.insecure_clone(), env.bob.insecure_clone());
    let before = balance(&env, &alice.pubkey());

    join(&mut env, &alice).unwrap();
    let entry_key = entry_address(&season_address(SEASON_ID), &alice.pubkey());
    let entry_account = env.svm.get_account(&entry_key).unwrap();
    let entry = Entry::try_deserialize(&mut entry_account.data.as_slice()).unwrap();
    assert_eq!(entry.player, alice.pubkey());
    assert_eq!(entry.joined_at, STARTS - 60);
    assert_eq!(
        before - balance(&env, &alice.pubkey()),
        FEE + entry_account.lamports + TX_FEE
    );
    assert!(join(&mut env, &alice).is_err());

    set_time(&mut env.svm, ENDS);
    assert_error(join(&mut env, &bob), SEASON_CLOSED);
    assert_eq!(season(&env).entrants, 1);
    assert_eq!(season(&env).pot, FEE);
}

/// Season and entry addresses are public, so anyone can send them lamports first. Anchor's init
/// then takes the CreateAccountAllowPrefund path (SIMD-0312, active on devnet and mainnet): the
/// season still opens, Alice still joins, and the stray lamports never count toward the pot.
#[test]
fn opens_and_joins_even_when_someone_prefunds_the_addresses() {
    let mut env = setup();
    let alice = env.alice.insecure_clone();
    let season_key = season_address(SEASON_ID);
    let prefund = env.svm.minimum_balance_for_rent_exemption(0);
    env.svm.airdrop(&season_key, prefund).unwrap();
    env.svm
        .airdrop(&entry_address(&season_key, &alice.pubkey()), prefund)
        .unwrap();

    open_season(&mut env);
    join(&mut env, &alice).unwrap();
    assert_eq!(season(&env).entrants, 1);
    assert_eq!(season(&env).pot, FEE);
}

#[test]
fn settles_the_pot_once_to_an_entrant_after_the_end() {
    let mut env = setup();
    open_season(&mut env);
    let (alice, bob) = (env.alice.insecure_clone(), env.bob.insecure_clone());
    join(&mut env, &alice).unwrap();
    join(&mut env, &bob).unwrap();
    let rent = balance(&env, &season_address(SEASON_ID)) - 2 * FEE;

    assert_error(
        settle(&mut env, &By::Admin, &alice.pubkey()),
        NOT_SETTLEABLE,
    );
    set_time(&mut env.svm, ENDS);
    assert_error(
        settle(&mut env, &By::Wallet(&bob), &bob.pubkey()),
        NOT_ADMIN,
    );
    // Only an entrant can win: a stranger has no entry in this season.
    assert!(settle(&mut env, &By::Admin, &Pubkey::new_unique()).is_err());

    let alice_before = balance(&env, &alice.pubkey());
    let admin_before = balance(&env, &ADMIN);
    settle(&mut env, &By::Admin, &alice.pubkey()).unwrap();
    assert_eq!(
        balance(&env, &alice.pubkey()) - alice_before,
        2 * FEE * 9 / 10
    );
    assert_eq!(balance(&env, &ADMIN) + TX_FEE - admin_before, 2 * FEE / 10);
    assert_eq!(balance(&env, &season_address(SEASON_ID)), rent);

    let settled = season(&env);
    assert!(settled.status == Status::Settled);
    assert_eq!(settled.winner, alice.pubkey());
    assert_eq!(settled.result_sha256, [9; 32]);
    assert_eq!(settled.pot, 0);
    assert_error(settle(&mut env, &By::Admin, &bob.pubkey()), NOT_SETTLEABLE);
    assert_error(refund(&mut env, &bob), NOT_REFUNDABLE);
}

#[test]
fn refunds_every_entry_once_after_a_cancel() {
    let mut env = setup();
    open_season(&mut env);
    let (alice, bob) = (env.alice.insecure_clone(), env.bob.insecure_clone());
    join(&mut env, &alice).unwrap();
    join(&mut env, &bob).unwrap();
    assert_error(refund(&mut env, &alice), NOT_REFUNDABLE);

    set_time(&mut env.svm, ENDS);
    cancel(&mut env).unwrap();
    let before = balance(&env, &alice.pubkey());
    let entry_rent = balance(
        &env,
        &entry_address(&season_address(SEASON_ID), &alice.pubkey()),
    );
    refund(&mut env, &alice).unwrap();
    assert_eq!(
        balance(&env, &alice.pubkey()) + TX_FEE - before,
        FEE + entry_rent
    );
    assert!(refund(&mut env, &alice).is_err());
    refund(&mut env, &bob).unwrap();
    assert_eq!(season(&env).pot, 0);
    assert!(season(&env).status == Status::Refunding);
}

#[test]
fn refunds_when_notchx_misses_the_settlement_window() {
    let mut env = setup();
    open_season(&mut env);
    let alice = env.alice.insecure_clone();
    join(&mut env, &alice).unwrap();

    set_time(&mut env.svm, ENDS + SETTLE_WINDOW - 1);
    assert_error(refund(&mut env, &alice), NOT_REFUNDABLE);
    set_time(&mut env.svm, ENDS + SETTLE_WINDOW);
    assert_error(
        settle(&mut env, &By::Admin, &alice.pubkey()),
        NOT_SETTLEABLE,
    );
    refund(&mut env, &alice).unwrap();
    assert_eq!(season(&env).pot, 0);
}
