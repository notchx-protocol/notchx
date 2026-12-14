import type { Store } from '@notchx/store';

/**
 * Reuses a read until the database changes. The indexer writes once an hour, so anonymous
 * requests share one result instead of each scanning every stored rating and price again.
 */
export function untilChanged<T>(store: Store, read: () => T): () => T {
  let cached: { version: string; value: T } | undefined;
  return () => {
    const version = store.writeVersion();
    if (cached?.version !== version) {
      cached = { version, value: read() };
    }
    return cached.value;
  };
}
