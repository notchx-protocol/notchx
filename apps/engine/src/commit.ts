import { getAddMemoInstruction } from '@solana-program/memo';

import type { Sender } from '@notchx/programs/send';

/** Sends a memo transaction and resolves with its signature once confirmed. */
export type Committer = (memo: string) => Promise<string>;

export function createMemoCommitter(send: Sender): Committer {
  return (memo) => send([getAddMemoInstruction({ memo })]);
}
