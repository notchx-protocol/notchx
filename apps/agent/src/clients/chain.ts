import { address, createSolanaRpc } from '@solana/kit';

import {
  accountBytes,
  attestationAddress,
  decodeEntry,
  decodeReceipt,
  decodeSeason,
  entryAddress,
  joinInstruction,
  postInstruction,
  receiptAddress,
} from '@notchx/programs';
import type { Entry, Receipt, Season } from '@notchx/programs';
import { createSender } from '@notchx/programs/send';

import type { Cited, Trace } from '../run/trace.ts';
import type { Address, KeyPairSigner } from '@solana/kit';

/** Devnet's genesis hash: the agent plays nowhere else, except a local validator. */
const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
/** getMultipleAccounts takes at most 100 accounts. */
const ACCOUNTS_PER_REQUEST = 100;

/** What the agent reads from Solana and the two transactions it sends. */
export interface AgentChain {
  /** The agent's wallet; undefined when it runs without a keypair. */
  readonly player: Address | undefined;
  season(season: Address): Promise<Cited<Season | undefined>>;
  /** Undefined data until the wallet joins, or without a keypair. */
  entry(season: Address): Promise<Cited<Entry | undefined>>;
  /** This wallet's receipts among `mints`. */
  receipts(mints: readonly Address[]): Promise<Cited<Receipt[]>>;
  /** Lamports. */
  balance(): Promise<Cited<bigint>>;
  join(season: Address): Promise<string>;
  call(mint: Address): Promise<string>;
}

/** Throws unless the RPC is devnet or a local validator: test SOL only, never real funds. */
export async function assertDevnet(rpcUrl: string): Promise<void> {
  if (LOCAL_HOSTS.has(new URL(rpcUrl).hostname)) {
    return;
  }
  const genesis = await createSolanaRpc(rpcUrl).getGenesisHash().send();
  if (genesis !== DEVNET_GENESIS) {
    throw new Error('The agent plays on Solana devnet only; AGENT_RPC_URL is another cluster.');
  }
}

export interface ChainOptions {
  readonly rpcUrl: string;
  readonly wsUrl: string;
  /** Undefined runs read-only: the agent can look but not play. */
  readonly signer: KeyPairSigner | undefined;
  readonly trace: Trace;
}

export function createChain({ rpcUrl, wsUrl, signer, trace }: ChainOptions): AgentChain {
  const rpc = createSolanaRpc(rpcUrl);
  const send = signer === undefined ? undefined : createSender({ rpcUrl, wsUrl, signer });

  function signing(): { player: Address; send: NonNullable<typeof send> } {
    if (signer === undefined || send === undefined) {
      throw new Error('This action needs AGENT_KEYPAIR_PATH.');
    }
    return { player: signer.address, send };
  }

  async function read<T>(
    at: Address,
    decode: (account: Address, data: Uint8Array) => T | undefined,
  ): Promise<Cited<T | undefined>> {
    const { value } = await rpc.getAccountInfo(at, { encoding: 'base64' }).send();
    return {
      data: value === null ? undefined : decode(at, accountBytes(value.data[0])),
      cite: trace.cite('solana', `getAccountInfo ${at}`),
    };
  }

  return {
    player: signer?.address,
    season: (at) => read(at, decodeSeason),
    async entry(season) {
      return signer === undefined
        ? { data: undefined, cite: trace.cite('solana', 'no keypair: not joined') }
        : read(await entryAddress(season, signer.address), decodeEntry);
    },
    async receipts(mints) {
      if (signer === undefined) {
        return { data: [], cite: trace.cite('solana', 'no keypair: no receipts') };
      }
      const addresses = await Promise.all(
        mints.map((mint) => receiptAddress(mint, signer.address)),
      );
      const chunks = Array.from(
        { length: Math.ceil(addresses.length / ACCOUNTS_PER_REQUEST) },
        (_, index) =>
          addresses.slice(index * ACCOUNTS_PER_REQUEST, (index + 1) * ACCOUNTS_PER_REQUEST),
      );
      const pages = await Promise.all(
        chunks.map((chunk) => rpc.getMultipleAccounts(chunk, { encoding: 'base64' }).send()),
      );
      const data = pages.flatMap(({ value }, page) =>
        value.flatMap((found, index) => {
          const at = chunks[page]?.[index];
          return found === null || at === undefined
            ? []
            : (decodeReceipt(at, accountBytes(found.data[0])) ?? []);
        }),
      );
      return {
        data,
        cite: trace.cite('solana', `getMultipleAccounts ${String(addresses.length)} receipt PDAs`),
      };
    },
    async balance() {
      const { player } = signing();
      const { value } = await rpc.getBalance(player).send();
      return { data: value, cite: trace.cite('solana', `getBalance ${player}`) };
    },
    async join(season) {
      const { player, send: sendTransaction } = signing();
      const entry = await entryAddress(season, player);
      return sendTransaction([joinInstruction({ player, season, entry })]);
    },
    async call(mint) {
      const { player, send: sendTransaction } = signing();
      const [attestation, receipt] = await Promise.all([
        attestationAddress(mint),
        receiptAddress(mint, player),
      ]);
      return sendTransaction([postInstruction({ caller: player, attestation, receipt, mint })]);
    },
  };
}

/** A base58 address from untrusted data, or undefined. */
export function parseAddress(value: string): Address | undefined {
  try {
    return address(value);
  } catch {
    return undefined;
  }
}
