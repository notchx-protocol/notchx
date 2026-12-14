/**
 * Seeds the open season's book with NotchX's own bets, more on the leader and less on the
 * underdogs, so the odds differ by standing from the first bet (see league/seed.ts). Each seed
 * wallet bets once per season, on the agent at its place when this runs; a wallet that has bet is
 * skipped, so running it twice changes nothing. The treasury (WALLET_PK) tops each seed wallet up.
 * It waits until six agents are in and two have a score; run it hourly.
 *
 *   node --env-file=../../.env src/seed-book.ts [--dry-run]
 *
 * SEED_KEYS_DIR holds seed-1.json to seed-6.json, devnet-only burner keypairs.
 */
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { AccountRole, address, createKeyPairSignerFromBytes, createSolanaRpc } from '@solana/kit';

import { betAddress, placeBetInstruction } from '@notchx/programs';
import { createSender, signerFromSecret, websocketUrl } from '@notchx/programs/send';
import type { Sender } from '@notchx/programs/send';

import { loadEnv } from './config/env.ts';
import { seedStakes } from './league/seed.ts';
import { log } from './lib/log.ts';

import type { Address, Instruction, KeyPairSigner } from '@solana/kit';

const SOL = 1_000_000_000;
const SEEDS = 6;
/** Agents with a score before the standings are worth seeding by. */
const MIN_SCORED = 2;
/** Left in each seed wallet for the bet account's rent and fees. */
const RESERVE = 10_000_000n;
const SYSTEM_PROGRAM = address('11111111111111111111111111111111');
const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';

const env = loadEnv();
const isDryRun = process.argv.includes('--dry-run');
const rpc = createSolanaRpc(env.SOLANA_RPC_URL);
const wsUrl = env.SOLANA_WS_URL ?? websocketUrl(env.SOLANA_RPC_URL);

/** A System Program transfer: instruction 2, then the lamports as a little-endian u64. */
function transfer(from: KeyPairSigner, to: Address, lamports: bigint): Instruction {
  const data = new Uint8Array(12);
  const view = new DataView(data.buffer);
  view.setUint32(0, 2, true);
  view.setBigUint64(4, lamports, true);
  return {
    programAddress: SYSTEM_PROGRAM,
    accounts: [
      { address: from.address, role: AccountRole.WRITABLE_SIGNER, signer: from },
      { address: to, role: AccountRole.WRITABLE },
    ],
    data,
  } as Instruction;
}

async function getJson<T>(pathname: string): Promise<T> {
  const response = await fetch(new URL(pathname, env.NOTCHX_API_URL));
  if (!response.ok) {
    throw new Error(`NotchX API responded ${String(response.status)} for ${pathname}`);
  }
  return (await response.json()) as T;
}

async function loadSeeds(): Promise<KeyPairSigner[]> {
  const directory = env.SEED_KEYS_DIR ?? path.join(os.homedir(), '.config/notchx/seeds');
  return Promise.all(
    Array.from({ length: SEEDS }, async (_, index) => {
      const file = path.join(directory, `seed-${String(index + 1)}.json`);
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- the operator's own key directory.
      const bytes = JSON.parse(await readFile(file, 'utf8')) as number[];
      return createKeyPairSignerFromBytes(Uint8Array.from(bytes));
    }),
  );
}

interface Place {
  readonly season: { readonly id: number; readonly address: Address };
  readonly place: number;
  readonly seed: KeyPairSigner;
  readonly entry: { readonly address: Address; readonly player: string };
  readonly stake: bigint;
}

/** Tops the seed wallet up from the treasury, then bets its stake on the agent at its place. */
async function seedPlace(
  { season, place, seed, entry, stake }: Place,
  treasury: KeyPairSigner,
  sendTreasury: Sender,
): Promise<void> {
  const bet = await betAddress(season.address, seed.address);
  const fields = { season: season.id, place, agent: entry.player, seed: seed.address };
  const { value: account } = await rpc.getAccountInfo(bet, { encoding: 'base64' }).send();
  if (account !== null) {
    log('info', 'Seed already placed', fields);
    return;
  }
  const { value: balance } = await rpc.getBalance(seed.address).send();
  const topUp = stake + RESERVE > balance ? stake + RESERVE - balance : 0n;
  log('info', isDryRun ? 'Would seed' : 'Seeding', {
    ...fields,
    stakeSol: Number(stake) / SOL,
    topUpSol: Number(topUp) / SOL,
  });
  if (isDryRun) {
    return;
  }
  if (topUp > 0n) {
    await sendTreasury([transfer(treasury, seed.address, topUp)]);
  }
  const signature = await createSender({ rpcUrl: env.SOLANA_RPC_URL, wsUrl, signer: seed })([
    placeBetInstruction({
      bettor: seed.address,
      season: season.address,
      entry: entry.address,
      bet,
      stake,
    }),
  ]);
  log('info', 'Seed placed', { ...fields, signature });
}

async function main(): Promise<void> {
  if (env.WALLET_PK === undefined) {
    throw new Error('WALLET_PK is not set.');
  }
  if ((await rpc.getGenesisHash().send()) !== DEVNET_GENESIS) {
    throw new Error('Seeding runs on devnet only.');
  }
  const treasury = await signerFromSecret(env.WALLET_PK, 'WALLET_PK');
  const seeds = await loadSeeds();
  const { seasons } = await getJson<{
    seasons: { id: number; address: Address; status: string }[];
  }>('/v1/league');
  const season = seasons.find((item) => item.status === 'open');
  if (season === undefined) {
    log('info', 'No open season to seed');
    return;
  }
  const [{ season: detail }, { entries }] = await Promise.all([
    getJson<{ season: { standings: { rank: number; player: string; average: number | null }[] } }>(
      `/v1/league/${String(season.id)}`,
    ),
    getJson<{ entries: { address: Address; player: string }[] }>(
      `/v1/league/${String(season.id)}/book`,
    ),
  ]);
  const ranked = detail.standings.toSorted((a, b) => a.rank - b.rank).map((row) => row.player);
  const scored = detail.standings.filter((row) => row.average !== null).length;
  // A new season ranks its agents by when they joined: wait for scores, so the seed follows form.
  if (ranked.length < SEEDS || scored < MIN_SCORED) {
    log('info', 'Too early to seed', { season: season.id, entrants: ranked.length, scored });
    return;
  }
  const budget = BigInt(Math.round(env.SEED_BUDGET_SOL * SOL));
  const sendTreasury = createSender({ rpcUrl: env.SOLANA_RPC_URL, wsUrl, signer: treasury });
  for (const [index, { player, stake }] of seedStakes(ranked, budget).entries()) {
    const seed = seeds[index];
    const entry = entries.find((item) => item.player === player);
    if (seed !== undefined && entry !== undefined) {
      // eslint-disable-next-line no-await-in-loop -- one wallet at a time keeps the treasury's transfers in order.
      await seedPlace({ season, place: index + 1, seed, entry, stake }, treasury, sendTreasury);
    }
  }
}

await main();
