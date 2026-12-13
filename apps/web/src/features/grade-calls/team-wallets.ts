import 'server-only';

import { z } from 'zod';

const MAINNET_RPC_URL = 'https://api.mainnet-beta.solana.com';
const TIMEOUT_MS = 3000;

export interface TeamWallet {
  readonly address: string;
  readonly label: string;
}

const authorities = z.object({
  mintAuthority: z.string().nullish(),
  freezeAuthority: z.string().nullish(),
});
const parsedMint = z.object({ data: z.object({ parsed: z.object({ info: authorities }) }) });
const mintSchema = z.object({ result: z.object({ value: parsedMint.nullable() }) });

/**
 * The wallets that hold a mint's authorities on mainnet, the team's on-chain keys. New
 * grade calls offer them as the wallet paid the team's cut. Empty when both are revoked or mainnet RPC does not answer.
 */
export async function teamWallets(mint: string): Promise<TeamWallet[]> {
  try {
    const response = await fetch(MAINNET_RPC_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getAccountInfo',
        params: [mint, { encoding: 'jsonParsed' }],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      next: { revalidate: 3600 },
    });
    const info = mintSchema.parse(await response.json()).result.value?.data.parsed.info;
    const mintAuthority = info?.mintAuthority ?? null;
    const freezeAuthority = info?.freezeAuthority ?? null;
    if (mintAuthority !== null && mintAuthority === freezeAuthority) {
      return [{ address: mintAuthority, label: 'Mint and freeze authority' }];
    }
    return [
      ...(mintAuthority === null ? [] : [{ address: mintAuthority, label: 'Mint authority' }]),
      ...(freezeAuthority === null
        ? []
        : [{ address: freezeAuthority, label: 'Freeze authority' }]),
    ];
  } catch {
    return [];
  }
}
