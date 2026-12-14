import type { Store } from '@notchx/store';

/** When apps/chain last read both programs in full, or null if it never has. */
export function syncedAt(store: Store): string | null {
  const at = store.chainSyncedAt();
  return at === undefined ? null : new Date(at).toISOString();
}
