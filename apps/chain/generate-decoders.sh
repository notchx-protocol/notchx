#!/bin/sh
# Regenerates the Carbon decoders from the programs' IDLs (run `anchor build` first).
# The Carbon 3 CLI isn't on npm yet, so the 2.0 CLI generates them and their manifests are
# moved to Carbon 3 and this workspace.
set -eu
cd "$(dirname "$0")"
for program in league receipts; do
  npx -y @sevenlabs-hq/carbon-cli@2.0.0 parse \
    --idl "../../target/idl/notchx_${program}.json" --name "notchx-${program}" \
    --out-dir "decoders/${program}" --as-crate --with-postgres false --with-graphql false
  sed -i.bak \
    -e 's/^edition = "2021"/edition = "2024"/' \
    -e 's/^rust-version = "1.96.1"/rust-version = "1.98.1"\npublish = false/' \
    -e '/^\[workspace\]$/d' \
    -e 's/carbon-core = { version = "2.0.0"/carbon-core = { version = "3.0.0"/' \
    -e 's/^solana-account = "4.3.2"/solana-account = "5.0.0"/' \
    -e 's/solana-instruction = { version = "3.4.1"/solana-instruction = { version = "4.0.0"/' \
    -e 's/^carbon-test-utils = "2.0.0"/carbon-test-utils = "3.0.0"/' \
    "decoders/${program}/Cargo.toml"
  rm "decoders/${program}/Cargo.toml.bak"
done
cargo fmt --all
