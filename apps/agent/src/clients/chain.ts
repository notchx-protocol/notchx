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
  receiptDay,
  RECEIPT_PROGRAM,
  RECEIPT_ACCOUNT_BASE58,
} from '@notchx/programs';
import type { Entry, Receipt, Season } from '@notchx/programs';
import { createSender, GENESIS } from '@notchx/programs/send';

import type { Cited, Trace } from '../run/trace.ts';
import type { Address, Base58EncodedBytes, KeyPairSigner } from '@solana/kit';

/** The agent plays on devnet (GENESIS.devnet) and nowhere else, except a local validator. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
/** Where a receipt keeps its caller, after the discriminator and the mint. */
const CALLER_OFFSET = 40n;

/** What the agent reads from Solana and the two transactions it sends. */
export interface AgentChain {
  /** The agent's wallet; undefined when it runs without a keypair. */
  readonly player: Address | undefined;
  season(season: Address): Promise<Cited<Season | undefined>>;
  /** Undefined data until the wallet joins, or without a keypair. */
  entry(season: Address): Promise<Cited<Entry | undefined>>;
  /** Every receipt this wallet posted, whichever tokens NotchX rates today. */
  receipts(): Promise<Cited<Receipt[]>>;
  /** Lamports. */
  balance(): Promise<Cited<bigint>>;
  join(season: Address): Promise<string>;
  /** Posts a receipt with the exits fixed in it, in basis points. */
  call(
    mint: Address,
    exits: { readonly takeProfitBps: number; readonly stopLossBps: number },
  ): Promise<string>;
}

/** Throws unless the RPC is devnet or a local validator: test SOL only, never real funds. */
export async function assertDevnet(rpcUrl: string): Promise<void> {
  if (LOCAL_HOSTS.has(new URL(rpcUrl).hostname)) {
    return;
  }
  const genesis = await createSolanaRpc(rpcUrl).getGenesisHash().send();
  if (genesis !== GENESIS.devnet) {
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
    async receipts() {
      if (signer === undefined) {
        return { data: [], cite: trace.cite('solana', 'no keypair: no receipts') };
      }
      const accounts = await rpc
        .getProgramAccounts(RECEIPT_PROGRAM, {
          encoding: 'base64',
          filters: [
            // By discriminator, not size: receipts from before exits existed are shorter.
            {
              memcmp: {
                offset: 0n,
                bytes: RECEIPT_ACCOUNT_BASE58 as Base58EncodedBytes,
                encoding: 'base58',
              },
            },
            {
              memcmp: {
                offset: CALLER_OFFSET,
                bytes: signer.address as string as Base58EncodedBytes,
                encoding: 'base58',
              },
            },
          ],
        })
        .send();
      return {
        data: accounts.flatMap(
          ({ pubkey, account }) => decodeReceipt(pubkey, accountBytes(account.data[0])) ?? [],
        ),
        cite: trace.cite('solana', `getProgramAccounts receipts by caller ${signer.address}`),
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
    async call(mint, exits) {
      const { player, send: sendTransaction } = signing();
      const day = receiptDay(Math.floor(Date.now() / 1000));
      const [attestation, receipt] = await Promise.all([
        attestationAddress(mint),
        receiptAddress(mint, player, day),
      ]);
      return sendTransaction([
        postInstruction({ caller: player, attestation, receipt, mint, day, exits }),
      ]);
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
