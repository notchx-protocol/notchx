use {
    anchor_lang::{
        prelude::{Clock, Pubkey},
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    litesvm::LiteSVM,
    notchx_league::{
        Bet, Config, Entry, Season, Status, ADMIN, BET_SEED, CONFIG_SEED, ENTRY_SEED, SEASON_SEED,
        SETTLE_WINDOW,
    },
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const SOL: u64 = 1_000_000_000;
const FEE: u64 = SOL / 20;
const STARTS: i64 = 1_800_000_000;
const ENDS: i64 = STARTS + 24 * 60 * 60;
/// Entries and bets close halfway through.
const LOCK: i64 = STARTS + 12 * 60 * 60;
const SEASON_ID: u32 = 7;
/// 10% of the entry pot to NotchX.
const FEE_BPS: u16 = 1_000;
/// 5% of what backers win to NotchX.
const RAKE_BPS: u16 = 500;
/// 20% of the winner's prize to its backers.
const BACKER_SHARE_BPS: u16 = 2_000;

// Anchor numbers custom errors from 6000, in declaration order.
const NOT_ADMIN: u32 = 6000;
const BAD_SEASON: u32 = 6001;
const SEASON_CLOSED: u32 = 6002;
const NOT_SETTLEABLE: u32 = 6003;
const NOT_REFUNDABLE: u32 = 6004;
const BETTING_CLOSED: u32 = 6006;
const BAD_STAKE: u32 = 6007;
const NO_RESULT_YET: u32 = 6008;
const BAD_CONFIG: u32 = 6009;

const MIN_STAKE_LESS_ONE: u64 = notchx_league::MIN_STAKE - 1;

/// What a transaction costs its fee payer in LiteSVM: one signature.
const TX_FEE: u64 = 5_000;

struct Env {
    svm: LiteSVM,
    treasury: Pubkey,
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

fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &notchx_league::id()).0
}

fn config_address() -> Pubkey {
    pda(&[CONFIG_SEED])
}

fn season_address(id: u32) -> Pubkey {
    pda(&[SEASON_SEED, &id.to_le_bytes()])
}

fn entry_address(season: &Pubkey, player: &Pubkey) -> Pubkey {
    pda(&[ENTRY_SEED, season.as_ref(), player.as_ref()])
}

fn bet_address(season: &Pubkey, bettor: &Pubkey) -> Pubkey {
    pda(&[BET_SEED, season.as_ref(), bettor.as_ref()])
}

/// Sends one instruction paid by `by`; on failure, returns the error as text. Signature checks
/// are off, so the NotchX wallet's transactions carry blank signatures for every signer: the
/// program still sees which accounts signed.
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

fn assert_error<T: std::fmt::Debug>(result: Result<T, String>, code: u32) {
    let error = result.expect_err("the transaction should fail");
    assert!(
        error.contains(&format!("Custom({code})")),
        "expected {code}, got {error}"
    );
}

fn read<T: AccountDeserialize>(env: &Env, address: &Pubkey) -> T {
    let account = env.svm.get_account(address).unwrap();
    T::try_deserialize(&mut account.data.as_slice()).unwrap()
}

fn balance(env: &Env, address: &Pubkey) -> u64 {
    env.svm.get_balance(address).unwrap_or(0)
}

fn rent(env: &Env, address: &Pubkey) -> u64 {
    let size = env.svm.get_account(address).unwrap().data.len();
    env.svm.minimum_balance_for_rent_exemption(size)
}

fn init_config(env: &mut Env, by: &By, rake_bps: u16, backer_share_bps: u16) -> Result<(), String> {
    let instruction = Instruction {
        program_id: notchx_league::id(),
        accounts: notchx_league::accounts::InitConfig {
            admin: by.key(),
            config: config_address(),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
        data: notchx_league::instruction::InitConfig {
            treasury: env.treasury,
            rake_bps,
            backer_share_bps,
        }
        .data(),
    };
    send(&mut env.svm, instruction, by)
}

fn update_config(
    env: &mut Env,
    admin: &Pubkey,
    new_admin: &Pubkey,
    rake_bps: u16,
) -> Result<(), String> {
    let instruction = Instruction {
        program_id: notchx_league::id(),
        accounts: notchx_league::accounts::UpdateConfig {
            admin: *admin,
            new_admin: *new_admin,
            config: config_address(),
        }
        .to_account_metas(None),
        data: notchx_league::instruction::UpdateConfig {
            treasury: env.treasury,
            rake_bps,
            backer_share_bps: BACKER_SHARE_BPS,
        }
        .data(),
    };
    send(&mut env.svm, instruction, &By::Admin)
}

/// LiteSVM with the program loaded and its config set up.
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
        treasury: Pubkey::new_unique(),
        alice: Keypair::new(),
        bob: Keypair::new(),
    };
    for user in [ADMIN, env.alice.pubkey(), env.bob.pubkey()] {
        env.svm.airdrop(&user, 10 * SOL).unwrap();
    }
    init_config(&mut env, &By::Admin, RAKE_BPS, BACKER_SHARE_BPS).unwrap();
    env
}

fn create(env: &mut Env, by: &By, id: u32, entry_fee: u64, fee_bps: u16) -> Result<(), String> {
    let instruction = Instruction {
        program_id: notchx_league::id(),
        accounts: notchx_league::accounts::CreateSeason {
            admin: by.key(),
            config: config_address(),
            season: season_address(id),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
        data: notchx_league::instruction::CreateSeason {
            id,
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
    create(env, &By::Admin, SEASON_ID, FEE, FEE_BPS).unwrap();
}

fn join_season(env: &mut Env, id: u32, player: &Keypair) -> Result<(), String> {
    let season = season_address(id);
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

fn join(env: &mut Env, player: &Keypair) -> Result<(), String> {
    join_season(env, SEASON_ID, player)
}

fn settle_with(env: &mut Env, by: &By, winner: &Pubkey, treasury: Pubkey) -> Result<(), String> {
    let season = season_address(SEASON_ID);
    let instruction = Instruction {
        program_id: notchx_league::id(),
        accounts: notchx_league::accounts::Settle {
            admin: by.key(),
            config: config_address(),
            treasury,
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

fn settle(env: &mut Env, winner: &Pubkey) -> Result<(), String> {
    let treasury = env.treasury;
    settle_with(env, &By::Admin, winner, treasury)
}

fn cancel(env: &mut Env) -> Result<(), String> {
    let instruction = Instruction {
        program_id: notchx_league::id(),
        accounts: notchx_league::accounts::Cancel {
            admin: ADMIN,
            config: config_address(),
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

/// Bets on `entry`, an agent's entry, in season `SEASON_ID`.
fn bet_on_entry(env: &mut Env, bettor: &Keypair, entry: Pubkey, amount: u64) -> Result<(), String> {
    let season = season_address(SEASON_ID);
    let instruction = Instruction {
        program_id: notchx_league::id(),
        accounts: notchx_league::accounts::PlaceBet {
            bettor: bettor.pubkey(),
            season,
            entry,
            bet: bet_address(&season, &bettor.pubkey()),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
        data: notchx_league::instruction::PlaceBet { amount }.data(),
    };
    send(&mut env.svm, instruction, &By::Wallet(bettor))
}

fn place_bet(env: &mut Env, bettor: &Keypair, agent: &Pubkey, amount: u64) -> Result<(), String> {
    let entry = entry_address(&season_address(SEASON_ID), agent);
    bet_on_entry(env, bettor, entry, amount)
}

/// Closes `owner`'s bet, signed by `signer`; returns what it moved to the signer, net of the
/// transaction fee.
fn close_bet_as(env: &mut Env, signer: &Keypair, owner: &Pubkey) -> Result<u64, String> {
    let season = season_address(SEASON_ID);
    let instruction = Instruction {
        program_id: notchx_league::id(),
        accounts: notchx_league::accounts::CloseBet {
            bettor: signer.pubkey(),
            season,
            bet: bet_address(&season, owner),
        }
        .to_account_metas(None),
        data: notchx_league::instruction::CloseBet {}.data(),
    };
    let before = balance(env, &signer.pubkey());
    send(&mut env.svm, instruction, &By::Wallet(signer))?;
    Ok(balance(env, &signer.pubkey()) + TX_FEE - before)
}

fn close_bet(env: &mut Env, bettor: &Keypair) -> Result<u64, String> {
    close_bet_as(env, bettor, &bettor.pubkey())
}

/// A funded wallet that bets but does not play.
fn bettor(env: &mut Env) -> Keypair {
    let keypair = Keypair::new();
    env.svm.airdrop(&keypair.pubkey(), 10 * SOL).unwrap();
    keypair
}

fn bet_rent(env: &Env) -> u64 {
    env.svm
        .minimum_balance_for_rent_exemption(8 + 32 + 32 + 32 + 8 + 8 + 8 + 1)
}

fn season(env: &Env) -> Season {
    read(env, &season_address(SEASON_ID))
}

/// Alice and Bob join; returns them.
fn two_entrants(env: &mut Env) -> (Keypair, Keypair) {
    open_season(env);
    let (alice, bob) = (env.alice.insecure_clone(), env.bob.insecure_clone());
    join(env, &alice).unwrap();
    join(env, &bob).unwrap();
    (alice, bob)
}

#[test]
fn only_the_admin_sets_and_hands_over_the_config_within_its_caps() {
    let mut env = setup();
    let alice = env.alice.insecure_clone();
    // The config exists once.
    assert!(init_config(&mut env, &By::Admin, RAKE_BPS, BACKER_SHARE_BPS).is_err());
    let config: Config = read(&env, &config_address());
    assert_eq!(
        (
            config.admin,
            config.treasury,
            config.rake_bps,
            config.backer_share_bps
        ),
        (ADMIN, env.treasury, RAKE_BPS, BACKER_SHARE_BPS)
    );

    assert_error(
        update_config(&mut env, &alice.pubkey(), &alice.pubkey(), 0),
        NOT_ADMIN,
    );
    assert_error(update_config(&mut env, &ADMIN, &ADMIN, 1_001), BAD_CONFIG);
    update_config(&mut env, &ADMIN, &alice.pubkey(), 0).unwrap();
    // Alice runs the arena now; the old wallet no longer can.
    assert_error(
        create(&mut env, &By::Admin, SEASON_ID, FEE, FEE_BPS),
        NOT_ADMIN,
    );
    create(&mut env, &By::Wallet(&alice), SEASON_ID, FEE, FEE_BPS).unwrap();
    assert_eq!(season(&env).rake_bps, 0);
}

#[test]
fn opens_a_sound_season_with_the_cuts_of_its_day() {
    let mut env = setup();
    let alice = env.alice.insecure_clone();
    assert_error(
        create(&mut env, &By::Wallet(&alice), SEASON_ID, FEE, FEE_BPS),
        NOT_ADMIN,
    );
    assert_error(
        create(&mut env, &By::Admin, SEASON_ID, 0, FEE_BPS),
        BAD_SEASON,
    );
    assert_error(
        create(&mut env, &By::Admin, SEASON_ID, FEE, 2_001),
        BAD_SEASON,
    );

    open_season(&mut env);
    // A later change of the cuts never reaches a live season.
    update_config(&mut env, &ADMIN, &ADMIN, 1_000).unwrap();
    let opened = season(&env);
    assert_eq!(
        (opened.id, opened.entry_fee, opened.fee_bps),
        (SEASON_ID, FEE, FEE_BPS)
    );
    assert_eq!(
        (opened.rake_bps, opened.backer_share_bps),
        (RAKE_BPS, BACKER_SHARE_BPS)
    );
    assert!(opened.status == Status::Open);
    assert_eq!((opened.pot, opened.staked, opened.escrow), (0, 0, 0));
}

#[test]
fn takes_one_entry_per_wallet_until_halfway() {
    let mut env = setup();
    open_season(&mut env);
    let (alice, bob) = (env.alice.insecure_clone(), env.bob.insecure_clone());
    let before = balance(&env, &alice.pubkey());
    join(&mut env, &alice).unwrap();
    let entry_key = entry_address(&season_address(SEASON_ID), &alice.pubkey());
    let entry: Entry = read(&env, &entry_key);
    assert_eq!(
        (entry.player, entry.joined_at),
        (alice.pubkey(), STARTS - 60)
    );
    assert_eq!(
        before - balance(&env, &alice.pubkey()),
        FEE + rent(&env, &entry_key) + TX_FEE
    );
    assert!(join(&mut env, &alice).is_err());

    set_time(&mut env.svm, LOCK);
    assert_error(join(&mut env, &bob), SEASON_CLOSED);
    assert_eq!((season(&env).entrants, season(&env).pot), (1, FEE));
}

/// Season, entry and bet addresses are public, so anyone can send them lamports first. Anchor's
/// init then takes the CreateAccountAllowPrefund path (SIMD-0312, active on devnet and
/// mainnet): everything still opens, and the stray lamports never count toward the pot.
#[test]
fn opens_joins_and_bets_even_when_someone_prefunds_the_addresses() {
    let mut env = setup();
    let alice = env.alice.insecure_clone();
    let carol = bettor(&mut env);
    let season_key = season_address(SEASON_ID);
    let prefund = env.svm.minimum_balance_for_rent_exemption(0);
    for address in [
        season_key,
        entry_address(&season_key, &alice.pubkey()),
        bet_address(&season_key, &carol.pubkey()),
    ] {
        env.svm.airdrop(&address, prefund).unwrap();
    }

    open_season(&mut env);
    join(&mut env, &alice).unwrap();
    place_bet(&mut env, &carol, &alice.pubkey(), SOL / 10).unwrap();
    assert_eq!((season(&env).entrants, season(&env).pot), (1, FEE));
    assert_eq!(season(&env).escrow, SOL / 10);
}

#[test]
fn settles_the_pot_once_to_an_entrant_after_the_end() {
    let mut env = setup();
    let (alice, bob) = two_entrants(&mut env);
    let season_key = season_address(SEASON_ID);

    assert_error(settle(&mut env, &alice.pubkey()), NOT_SETTLEABLE);
    set_time(&mut env.svm, ENDS);
    let treasury = env.treasury;
    assert_error(
        settle_with(&mut env, &By::Wallet(&bob), &bob.pubkey(), treasury),
        NOT_ADMIN,
    );
    assert_error(
        settle_with(&mut env, &By::Admin, &alice.pubkey(), Pubkey::new_unique()),
        BAD_CONFIG,
    );
    // Only an entrant can win: a stranger has no entry in this season.
    assert!(settle(&mut env, &Pubkey::new_unique()).is_err());

    let alice_before = balance(&env, &alice.pubkey());
    settle(&mut env, &alice.pubkey()).unwrap();
    assert_eq!(
        balance(&env, &alice.pubkey()) - alice_before,
        2 * FEE * 9 / 10
    );
    assert_eq!(balance(&env, &env.treasury), 2 * FEE / 10);
    assert_eq!(balance(&env, &season_key), rent(&env, &season_key));

    let settled = season(&env);
    assert!(settled.status == Status::Settled);
    assert_eq!(
        (settled.winner, settled.result_sha256),
        (alice.pubkey(), [9; 32])
    );
    assert_eq!((settled.pot, settled.escrow), (0, 0));
    assert_error(settle(&mut env, &bob.pubkey()), NOT_SETTLEABLE);
    assert_error(refund(&mut env, &bob), NOT_REFUNDABLE);
}

#[test]
fn refunds_every_entry_once_after_a_cancel() {
    let mut env = setup();
    let (alice, bob) = two_entrants(&mut env);
    assert_error(refund(&mut env, &alice), NOT_REFUNDABLE);

    set_time(&mut env.svm, ENDS);
    cancel(&mut env).unwrap();
    let before = balance(&env, &alice.pubkey());
    let entry_rent = rent(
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
    assert_eq!(balance(&env, &env.treasury), 0);
}

#[test]
fn refunds_when_notchx_misses_the_settlement_window() {
    let mut env = setup();
    let (alice, _) = two_entrants(&mut env);
    set_time(&mut env.svm, ENDS + SETTLE_WINDOW - 1);
    assert_error(refund(&mut env, &alice), NOT_REFUNDABLE);

    set_time(&mut env.svm, ENDS + SETTLE_WINDOW);
    // Too late to settle: the season now belongs to the refunds.
    assert_error(settle(&mut env, &alice.pubkey()), NOT_SETTLEABLE);
    assert_error(cancel(&mut env), NOT_SETTLEABLE);
    refund(&mut env, &alice).unwrap();
    assert_eq!(season(&env).pot, FEE);
}

#[test]
fn early_backers_of_the_winner_take_the_most() {
    let mut env = setup();
    let (alice, bob) = two_entrants(&mut env);
    let (carol, dave, erin) = (bettor(&mut env), bettor(&mut env), bettor(&mut env));
    let season_key = season_address(SEASON_ID);

    // Carol and Erin back at the start, counting double; Dave backs Alice halfway to the lock,
    // counting one and a half.
    set_time(&mut env.svm, STARTS);
    place_bet(&mut env, &carol, &alice.pubkey(), 3 * SOL / 10).unwrap();
    place_bet(&mut env, &erin, &bob.pubkey(), 2 * SOL / 10).unwrap();
    set_time(&mut env.svm, STARTS + 6 * 60 * 60);
    place_bet(&mut env, &dave, &alice.pubkey(), SOL / 10).unwrap();

    let dave_bet: Bet = read(&env, &bet_address(&season_key, &dave.pubkey()));
    assert_eq!(
        (dave_bet.stake, dave_bet.weight),
        (SOL / 10, 15 * SOL / 100)
    );
    let backing: Entry = read(&env, &entry_address(&season_key, &alice.pubkey()));
    assert_eq!(
        (backing.staked, backing.weight, backing.backers),
        (4 * SOL / 10, 75 * SOL / 100, 2)
    );
    let open = season(&env);
    assert_eq!(
        (open.staked, open.escrow, open.bets, open.pot),
        (6 * SOL / 10, 6 * SOL / 10, 3, 2 * FEE)
    );
    assert_error(close_bet(&mut env, &carol), NO_RESULT_YET);

    set_time(&mut env.svm, ENDS);
    let alice_before = balance(&env, &alice.pubkey());
    settle(&mut env, &alice.pubkey()).unwrap();
    // Pot 0.1: NotchX 0.01, prize 0.09, of which 20% (0.018) goes to Alice's backers.
    assert_eq!(
        balance(&env, &alice.pubkey()) - alice_before,
        72 * SOL / 1_000
    );
    // NotchX also takes 5% of the 0.2 Erin lost.
    assert_eq!(balance(&env, &env.treasury), 2 * SOL / 100);
    // Backers share 0.19 + 0.018 = 0.208 by weight: Carol 0.6/0.75, Dave 0.15/0.75.
    let bet_rent = bet_rent(&env);
    assert_eq!(
        close_bet(&mut env, &carol).unwrap(),
        3 * SOL / 10 + 1_664 * SOL / 10_000 + bet_rent
    );
    assert_eq!(
        close_bet(&mut env, &dave).unwrap(),
        SOL / 10 + 416 * SOL / 10_000 + bet_rent
    );
    assert_eq!(close_bet(&mut env, &erin).unwrap(), bet_rent);
    assert!(close_bet(&mut env, &carol).is_err());
    // Every lamport is paid out: the season keeps only its rent.
    assert_eq!(season(&env).escrow, 0);
    assert_eq!(balance(&env, &season_key), rent(&env, &season_key));
}

#[test]
fn takes_one_bet_per_wallet_on_an_entrant_of_the_season_before_halfway() {
    let mut env = setup();
    open_season(&mut env);
    let (alice, bob) = (env.alice.insecure_clone(), env.bob.insecure_clone());
    join(&mut env, &alice).unwrap();
    // Bob plays another season only.
    create(&mut env, &By::Admin, SEASON_ID + 1, FEE, FEE_BPS).unwrap();
    join_season(&mut env, SEASON_ID + 1, &bob).unwrap();
    let (carol, dave) = (bettor(&mut env), bettor(&mut env));

    assert_error(
        place_bet(&mut env, &carol, &alice.pubkey(), MIN_STAKE_LESS_ONE),
        BAD_STAKE,
    );
    assert!(place_bet(&mut env, &carol, &bob.pubkey(), SOL / 10).is_err());
    let other_entry = entry_address(&season_address(SEASON_ID + 1), &bob.pubkey());
    assert!(bet_on_entry(&mut env, &carol, other_entry, SOL / 10).is_err());

    place_bet(&mut env, &carol, &alice.pubkey(), SOL / 10).unwrap();
    assert!(place_bet(&mut env, &carol, &alice.pubkey(), SOL / 10).is_err());
    // A bet has no most: Erin stakes 1,000 SOL.
    let erin = bettor(&mut env);
    env.svm.airdrop(&erin.pubkey(), 1_000 * SOL).unwrap();
    place_bet(&mut env, &erin, &alice.pubkey(), 1_000 * SOL).unwrap();
    // Nobody but Carol can close her bet.
    set_time(&mut env.svm, ENDS + SETTLE_WINDOW);
    assert!(close_bet_as(&mut env, &dave, &carol.pubkey()).is_err());

    set_time(&mut env.svm, LOCK);
    assert_error(
        place_bet(&mut env, &dave, &alice.pubkey(), SOL / 10),
        BETTING_CLOSED,
    );
}

#[test]
fn returns_every_stake_when_nobody_backed_the_winner() {
    let mut env = setup();
    let (alice, bob) = two_entrants(&mut env);
    let carol = bettor(&mut env);
    place_bet(&mut env, &carol, &bob.pubkey(), SOL / 10).unwrap();

    set_time(&mut env.svm, ENDS);
    let alice_before = balance(&env, &alice.pubkey());
    settle(&mut env, &alice.pubkey()).unwrap();
    // Alice keeps her whole prize, and NotchX takes no commission.
    assert_eq!(
        balance(&env, &alice.pubkey()) - alice_before,
        2 * FEE * 9 / 10
    );
    assert_eq!(balance(&env, &env.treasury), 2 * FEE / 10);
    assert_eq!(
        close_bet(&mut env, &carol).unwrap(),
        SOL / 10 + bet_rent(&env)
    );
}

#[test]
fn returns_every_stake_after_a_cancel_or_a_missed_window() {
    let mut env = setup();
    let (alice, _) = two_entrants(&mut env);
    let carol = bettor(&mut env);
    place_bet(&mut env, &carol, &alice.pubkey(), SOL / 5).unwrap();
    set_time(&mut env.svm, ENDS);
    cancel(&mut env).unwrap();
    assert_eq!(
        close_bet(&mut env, &carol).unwrap(),
        SOL / 5 + bet_rent(&env)
    );

    let mut env = setup();
    let (alice, _) = two_entrants(&mut env);
    let dave = bettor(&mut env);
    place_bet(&mut env, &dave, &alice.pubkey(), SOL / 2).unwrap();
    set_time(&mut env.svm, ENDS + SETTLE_WINDOW - 1);
    assert_error(close_bet(&mut env, &dave), NO_RESULT_YET);
    set_time(&mut env.svm, ENDS + SETTLE_WINDOW);
    assert_eq!(
        close_bet(&mut env, &dave).unwrap(),
        SOL / 2 + bet_rent(&env)
    );
    assert_eq!(season(&env).escrow, 0);
}
