import type { RunRecord } from '@notchx/store';

import { explorerUrl } from '../http/explorer.ts';

/** A run without its payload, with links to the payload and its Solana commitment. */
export function runSummary(run: RunRecord) {
  return {
    id: run.id,
    asOf: run.asOf,
    methodology: run.methodology,
    tokenCount: run.tokenCount,
    payloadSha256: run.payloadSha256,
    payloadPath: `/v1/runs/${run.id}/payload`,
    commitment:
      run.commitment === null
        ? null
        : {
            ...run.commitment,
            explorerUrl: explorerUrl(`tx/${run.commitment.signature}`, run.commitment.cluster),
          },
  };
}
