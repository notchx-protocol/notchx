use anchor_lang::prelude::*;

pub const SAS_PROGRAM: Pubkey = pubkey!("22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG");
/// The NotchX credential and its grade schema on devnet, as the indexer created them.
pub const NOTCHX_CREDENTIAL: Pubkey = pubkey!("CF7U6aEtS5oLAmEkLqjr2HsCkQn5hpjV97Du7EYstVXi");
pub const NOTCHX_SCHEMA: Pubkey = pubkey!("ACUG6gCp4ZEiroBihrUzXXpbP7fj1V8FNtTNxFwq6sxG");

/// Grades from worst to best: a grade's index is its rank.
pub const GRADES: [&str; 10] = ["D", "C", "CC", "CCC", "B", "BB", "BBB", "A", "AA", "AAA"];

pub const RECEIPT_SEED: &[u8] = b"receipt";
/// A receipt's day is its UTC day: the Unix time divided by this.
pub const SECONDS_PER_DAY: i64 = 86_400;
