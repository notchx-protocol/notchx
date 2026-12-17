/**
 * Seeds the open season's book with NotchX's own bets, more on the leader and less on the
 * underdogs, so the odds differ by standing from the first bet (see league/seed.ts). Each seed
 * wallet bets once per season, on the agent at its place when this runs; a wallet that has bet is
 * skipped, so running it twice changes nothing. The treasury (WALLET_PK) tops each seed wallet up,
 * and keeps NotchX's own agents able to pay the entry fee, so they join every season.
 * It waits until six agents are in and two have a score. With MY_WALLET_PK set, twelve crowd
 * wallets derived from it, and funded by it, also bet small amounts through the betting window,
 * each at its own moment: run it every 10 minutes, one run at a time (deploy/coolify.md), so
 * those bets land near their moments.
 *
 *   node --env-file=../../.env src/seed-book.ts [--dry-run]
 *
 * SEED_KEYS_DIR holds seed-1.json to seed-6.json, devnet-only burner keypairs.
 */
import { createHash, randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import {
  AccountRole,
  address,
  createKeyPairSignerFromPrivateKeyBytes,
  createSolanaRpc,
} from '@solana/kit';

import {
  accountBytes,
  betAddress,
  betPayout,
  closeBetInstruction,
  decodeBet,
  decodeSeason,
  lockAt,
  MIN_STAKE,
  NOTCHX_AGENTS,
  NOTCHX_SEEDS,
  placeBetInstruction,
} from '@notchx/programs';
import type { Bet, Entry, Season } from '@notchx/programs';
import { createSender, GENESIS, signerFromSecret, websocketUrl } from '@notchx/programs/send';
import type { Sender } from '@notchx/programs/send';

import { loadEnv } from './config/env.ts';
import { agentTopUp, crowdPick, seedStakes, topUps } from './league/seed.ts';
import { log } from './lib/log.ts';

import type { Address, Instruction, KeyPairSigner } from '@solana/kit';

const SOL = 1_000_000_000;
const SEEDS = 6;
/** Agents with a score before the standings are worth seeding by. */
const MIN_SCORED = 2;
/** Left in each seed wallet for the bet account's rent and fees. */
const RESERVE = 10_000_000n;
const SYSTEM_PROGRAM = address('11111111111111111111111111111111');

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
      return signerFromSecret(await readFile(file, 'utf8'), file);
    }),
  );
}

/** One agent in the season's book, as apps/api serves it; lamports are strings. */
interface BookEntry {
  readonly address: Address;
  readonly player: Address;
  readonly joinedAt: number;
  readonly staked: string;
  readonly weight: string;
  readonly backers: number;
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
): Promise<'placed' | 'already placed'> {
  const bet = await betAddress(season.address, seed.address);
  const fields = { season: season.id, place, agent: entry.player, seed: seed.address };
  const { value: account } = await rpc.getAccountInfo(bet, { encoding: 'base64' }).send();
  if (account !== null) {
    log('info', 'Seed already placed', fields);
    return 'already placed';
  }
  const { value: balance } = await rpc.getBalance(seed.address).send();
  const topUp = stake + RESERVE > balance ? stake + RESERVE - balance : 0n;
  log('info', isDryRun ? 'Would seed' : 'Seeding', {
    ...fields,
    stakeSol: Number(stake) / SOL,
    topUpSol: Number(topUp) / SOL,
  });
  if (isDryRun) {
    return 'placed';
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
  return 'placed';
}

/** Top-ups stop this long before bets close, so none lands after. */
const LOCK_MARGIN_SECONDS = 300;
/** Top-up wallets: each bets at most once a season, so this caps a season's top-ups. */
const TOP_UP_WALLETS = 24;

/** A wallet derived from the treasury's secret and a label, so there is no key file to keep. */
async function derivedSigner(secret: string, label: string): Promise<KeyPairSigner> {
  const seed = createHash('sha256').update(`${label}/${secret}`).digest();
  return createKeyPairSignerFromPrivateKeyBytes(Uint8Array.from(seed));
}

/**
 * The top-up wallets. The same wallets serve every season (a bet is per season and wallet);
 * apps/web labels them NotchX seeds.
 */
const topUpSigners = (secret: string) =>
  Promise.all(
    Array.from({ length: TOP_UP_WALLETS }, (_, index) =>
      derivedSigner(secret, `notchx-top-up/${String(index)}`),
    ),
  );

/** Season 1's first two top-ups, from before the wallets above: kept so their bets get claimed. */
const legacyTopUpSigners = (secret: string) =>
  Promise.all(
    [0, 1].map((index) => derivedSigner(secret, `notchx-seed-top-up/1/${String(index)}`)),
  );

/** The wallets with what each has bet this season, undefined for those still free. */
async function walletBets(
  signers: readonly KeyPairSigner[],
  season: Address,
): Promise<{ signer: KeyPairSigner; stake: bigint | undefined }[]> {
  const bets = await Promise.all(signers.map((signer) => betAddress(season, signer.address)));
  const { value } = await rpc.getMultipleAccounts(bets, { encoding: 'base64' }).send();
  return signers.map((signer, index) => {
    const info = value[index];
    const bet = bets[index];
    const placed =
      info && bet !== undefined ? decodeBet(bet, accountBytes(info.data[0])) : undefined;
    return { signer, stake: placed?.stake };
  });
}

/** Closes one bet, paying out to its wallet; a failure waits for the next run. */
async function claim(
  wallet: KeyPairSigner,
  season: { id: number; address: Address },
  bet: Bet,
  payout: bigint,
) {
  const fields = { season: season.id, wallet: wallet.address, payoutSol: Number(payout) / SOL };
  log('info', isDryRun ? 'Would claim' : 'Claiming', fields);
  if (isDryRun) {
    return;
  }
  try {
    const signature = await createSender({ rpcUrl: env.SOLANA_RPC_URL, wsUrl, signer: wallet })([
      closeBetInstruction({ bettor: wallet.address, season: season.address, bet: bet.address }),
    ]);
    log('info', 'Claimed', { ...fields, signature });
  } catch (error) {
    log('warn', 'Could not claim; the next run tries again', {
      ...fields,
      error: error instanceof Error ? error.message : 'unknown error',
    });
  }
}

/** The wallets' bets in `season` that pay out now: won, lost (rent back) or refunded. */
async function finishedBets(
  wallets: readonly KeyPairSigner[],
  season: Address,
  now: number,
): Promise<{ wallet: KeyPairSigner; bet: Bet; payout: bigint }[]> {
  const bets = await Promise.all(wallets.map((wallet) => betAddress(season, wallet.address)));
  const { value } = await rpc.getMultipleAccounts([season, ...bets], { encoding: 'base64' }).send();
  const [seasonInfo, ...betInfos] = value;
  const state = seasonInfo ? decodeSeason(season, accountBytes(seasonInfo.data[0])) : undefined;
  if (state === undefined) {
    return [];
  }
  return wallets
    .map((wallet, index) => {
      const info = betInfos[index];
      const address = bets[index];
      const bet = info && address ? decodeBet(address, accountBytes(info.data[0])) : undefined;
      const payout = bet ? betPayout(state, bet, now) : undefined;
      return bet === undefined || payout === undefined ? undefined : { wallet, bet, payout };
    })
    .filter((item) => item !== undefined);
}

/**
 * Pays out every NotchX wallet's bets in seasons with a result, so winnings and stakes return to
 * the wallets and the next seed tops up only what is missing.
 */
async function claimFinished(
  wallets: readonly KeyPairSigner[],
  seasons: readonly { readonly id: number; readonly address: Address }[],
): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  for (const season of seasons) {
    /* eslint-disable no-await-in-loop -- one season and wallet at a time: devnet's RPC limits bursts. */
    const finished = await finishedBets(wallets, season.address, now);
    for (const { wallet, bet, payout } of finished) {
      await claim(wallet, season, bet, payout);
    }
    /* eslint-enable no-await-in-loop */
  }
}

/**
 * Keeps the odds rising down the standings while bets are open: seed bets on the agents that
 * climbed past their seed (see topUps), from fresh top-up wallets, within SEED_TOP_UP_BUDGET_SOL a
 * season.
 */
async function rebalance(
  signers: readonly KeyPairSigner[],
  season: { readonly id: number; readonly address: Address },
  ranked: readonly string[],
  book: readonly BookEntry[],
  treasury: KeyPairSigner,
  sendTreasury: Sender,
): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const state = await takingBets(season.address, now);
  if (state === undefined) {
    log('info', 'Bets are closed: no top-ups', { season: season.id });
    return;
  }
  const entries: Entry[] = ranked
    .map((player) => book.find((candidate) => candidate.player === player))
    .filter((item) => item !== undefined)
    .map((item) => ({
      address: item.address,
      season: season.address,
      player: item.player,
      joinedAt: item.joinedAt,
      staked: BigInt(item.staked),
      weight: BigInt(item.weight),
      backers: item.backers,
    }));
  const wallets = await walletBets(signers, season.address);
  const spent = wallets.reduce((sum, { stake = 0n }) => sum + stake, 0n);
  const free = wallets.filter(({ stake }) => stake === undefined).map(({ signer }) => signer);
  const left = BigInt(Math.round(env.SEED_TOP_UP_BUDGET_SOL * SOL)) - spent;
  const budget = left > 0n ? left : 0n;
  const plan = topUps({ season: state, entries, now, budget });
  let status = 'Topping up';
  if (plan.length === 0) {
    // With less than a bet left, an empty plan says nothing about the odds: the bets placed hold them.
    status =
      budget < MIN_STAKE
        ? 'Top-up budget spent: the odds stay where the bets put them'
        : 'Odds follow the standings';
  }
  log('info', status, {
    season: season.id,
    spentSol: Number(spent) / SOL,
    freeWallets: free.length,
  });
  for (const [index, { player, stake }] of plan.slice(0, free.length).entries()) {
    const signer = free[index];
    const entry = entries.find((item) => item.player === player);
    if (signer === undefined || entry === undefined) continue;
    const place = ranked.indexOf(player) + 1;
    // eslint-disable-next-line no-await-in-loop -- one wallet at a time keeps the treasury's transfers in order.
    await seedPlace({ season, place, seed: signer, entry, stake }, treasury, sendTreasury);
  }
}

/** The season while it takes bets, short of the lock margin; undefined once they are closed. */
async function takingBets(season: Address, now: number): Promise<Season | undefined> {
  const { value } = await rpc.getAccountInfo(season, { encoding: 'base64' }).send();
  const state = value === null ? undefined : decodeSeason(season, accountBytes(value.data[0]));
  return state?.status === 'open' && now <= lockAt(state) - LOCK_MARGIN_SECONDS ? state : undefined;
}

/** Crowd wallets: each bets once a season. */
const CROWD_WALLETS = 12;
/** The most crowd bets one run places, so bets that came due together still land apart. */
const CROWD_PER_RUN = 3;
/** Crowd bets start 20 minutes into a season: the agents look every 15 minutes, so they are in. */
const CROWD_DELAY_SECONDS = 1200;
/** A random pause between two crowd bets in one run: half a minute to six minutes. */
const crowdPause = () => randomInt(30_000, 360_000);

const crowdSigners = (secret: string) =>
  Promise.all(
    Array.from({ length: CROWD_WALLETS }, (_, index) =>
      derivedSigner(secret, `notchx-crowd/${String(index)}`),
    ),
  );

interface Crowd {
  readonly signers: readonly KeyPairSigner[];
  readonly funder: KeyPairSigner;
  readonly send: Sender;
}

/**
 * Small bets from the crowd wallets, each at its own moment in the betting window (see
 * crowdPick): a run places those whose moment has passed, oldest first, a random pause apart.
 */
async function crowdBets(
  crowd: Crowd,
  season: { readonly id: number; readonly address: Address },
  ranked: readonly string[],
  book: readonly BookEntry[],
): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const state = await takingBets(season.address, now);
  if (state === undefined || book.length === 0) {
    return;
  }
  const window = {
    from: state.startsAt + CROWD_DELAY_SECONDS,
    until: lockAt(state) - LOCK_MARGIN_SECONDS,
  };
  const players = book.map((entry) => entry.player).toSorted((a, b) => a.localeCompare(b));
  const wallets = await walletBets(crowd.signers, season.address);
  const due = wallets
    .map(({ signer, stake }, index) => ({
      signer,
      placed: stake !== undefined,
      pick: crowdPick(season.id, index, players, window),
    }))
    .filter(({ placed, pick }) => !placed && pick !== undefined && pick.at <= now)
    .toSorted((left, right) => (left.pick?.at ?? 0) - (right.pick?.at ?? 0))
    .slice(0, CROWD_PER_RUN);
  log('info', 'Crowd bets', {
    season: season.id,
    placed: wallets.filter(({ stake }) => stake !== undefined).length,
    due: due.length,
  });
  for (const [order, { signer, pick }] of due.entries()) {
    const entry = book.find((item) => item.player === pick?.player);
    if (pick === undefined || entry === undefined) continue;
    /* eslint-disable no-await-in-loop -- one wallet at a time, a pause apart, like people betting. */
    if (!isDryRun && order > 0) {
      await sleep(crowdPause());
    }
    const place = ranked.indexOf(entry.player) + 1;
    await seedPlace(
      { season, place, seed: signer, entry, stake: pick.stake },
      crowd.funder,
      crowd.send,
    );
    /* eslint-enable no-await-in-loop */
  }
}

/** Tops up each reference agent that could soon not pay a season's entry fee. */
async function fundAgents(treasury: KeyPairSigner, sendTreasury: Sender): Promise<void> {
  for (const wallet of NOTCHX_AGENTS) {
    const agent = address(wallet);
    // eslint-disable-next-line no-await-in-loop -- one wallet at a time keeps the treasury's transfers in order.
    const { value: balance } = await rpc.getBalance(agent).send();
    const amount = agentTopUp(balance);
    if (amount === 0n) continue;
    log('info', isDryRun ? 'Would fund agent' : 'Funding agent', {
      agent,
      balanceSol: Number(balance) / SOL,
      topUpSol: Number(amount) / SOL,
    });
    if (!isDryRun) {
      // eslint-disable-next-line no-await-in-loop -- as above.
      await sendTreasury([transfer(treasury, agent, amount)]);
    }
  }
}

async function main(): Promise<void> {
  if (env.WALLET_PK === undefined) {
    throw new Error('WALLET_PK is not set.');
  }
  if ((await rpc.getGenesisHash().send()) !== GENESIS.devnet) {
    throw new Error('Seeding runs on devnet only.');
  }
  const treasury = await signerFromSecret(env.WALLET_PK, 'WALLET_PK');
  const seeds = await loadSeeds();
  const topUpKeys = await topUpSigners(env.WALLET_PK);
  const crowd: Crowd | undefined =
    env.MY_WALLET_PK === undefined
      ? undefined
      : await (async (secret: string) => {
          const funder = await signerFromSecret(secret, 'MY_WALLET_PK');
          return {
            signers: await crowdSigners(secret),
            funder,
            send: createSender({ rpcUrl: env.SOLANA_RPC_URL, wsUrl, signer: funder }),
          };
        })(env.MY_WALLET_PK);
  const wallets = [
    ...seeds,
    ...topUpKeys,
    ...(await legacyTopUpSigners(env.WALLET_PK)),
    ...(crowd?.signers ?? []),
  ];
  // The web labels these addresses: a re-encoded WALLET_PK would derive unlabelled wallets and
  // spend a fresh top-up budget, so stop instead.
  const stray = wallets.find((wallet) => !NOTCHX_SEEDS.has(wallet.address));
  if (stray !== undefined) {
    throw new Error(
      `${stray.address} is not a NotchX seed wallet: did WALLET_PK or the keys change?`,
    );
  }
  const sendTreasury = createSender({ rpcUrl: env.SOLANA_RPC_URL, wsUrl, signer: treasury });
  await fundAgents(treasury, sendTreasury);
  const { seasons } = await getJson<{
    seasons: { id: number; address: Address; status: string }[];
  }>('/v1/league');
  await claimFinished(wallets, seasons);
  const season = seasons.find((item) => item.status === 'open');
  if (season === undefined) {
    log('info', 'No open season to seed');
    return;
  }
  const [{ season: detail }, { entries }] = await Promise.all([
    getJson<{ season: { standings: { rank: number; player: string; average: number | null }[] } }>(
      `/v1/league/${String(season.id)}`,
    ),
    getJson<{ entries: BookEntry[] }>(`/v1/league/${String(season.id)}/book`),
  ]);
  const ranked = detail.standings.toSorted((a, b) => a.rank - b.rank).map((row) => row.player);
  if (crowd !== undefined) {
    await crowdBets(crowd, season, ranked, entries);
  }
  const scored = detail.standings.filter((row) => row.average !== null).length;
  // A new season ranks its agents by when they joined: wait for scores, so the seed follows form.
  if (ranked.length < SEEDS || scored < MIN_SCORED) {
    log('info', 'Too early to seed', { season: season.id, entrants: ranked.length, scored });
    return;
  }
  const budget = BigInt(Math.round(env.SEED_BUDGET_SOL * SOL));
  let isSeeded = true;
  for (const [index, { player, stake }] of seedStakes(ranked, budget).entries()) {
    const seed = seeds[index];
    const entry = entries.find((item) => item.player === player);
    if (seed === undefined || entry === undefined) continue;
    // eslint-disable-next-line no-await-in-loop -- one wallet at a time keeps the treasury's transfers in order.
    const outcome = await seedPlace(
      { season, place: index + 1, seed, entry, stake },
      treasury,
      sendTreasury,
    );
    isSeeded &&= outcome === 'already placed';
  }
  // The book lags a seed just placed by a few seconds: top up from the next run on.
  if (isSeeded) {
    await rebalance(topUpKeys, season, ranked, entries, treasury, sendTreasury);
  }
}

await main();
