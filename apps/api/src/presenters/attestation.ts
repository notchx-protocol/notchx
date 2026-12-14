import type { Store } from '@notchx/store';

import { explorerUrl } from '../http/explorer.ts';

/** The Solana Attestation Service program, the same on devnet and mainnet. */
export const SAS_PROGRAM = '22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG';

/** A token's live grade attestation, or null when it has none. */
export function attestationOf(store: Store, tokenAddress: string) {
  const found = store
    .attestations()
    .find((attestation) => attestation.tokenAddress === tokenAddress);
  if (found === undefined) {
    return null;
  }
  const { address, runId, signature, cluster, credential, schema } = found;
  return {
    address,
    runId,
    signature,
    cluster,
    credential,
    schema,
    program: SAS_PROGRAM,
    explorerUrl: explorerUrl(`address/${address}`, cluster),
  };
}
