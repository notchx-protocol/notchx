import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { address, getAddressEncoder } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { seasonAddress } from '@notchx/programs';
import type { Receipt, Season } from '@notchx/programs';
import { openStore } from '@notchx/store';
import type { Store } from '@notchx/store';

import { openCallMints, storedLeagueChain } from './chain.ts';

const SEASON = await seasonAddress(1);
const ALICE = address('2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM');

/** Alice's entry in `season`, as apps/chain stores it. */
function entryBytes(season: string): Uint8Array {
  const data = new Uint8Array(101);
  data.set([63, 18, 152, 113, 215, 246, 221, 250]);
  data.set(getAddressEncoder().encode(address(season)), 8);
  data.set(getAddressEncoder().encode(ALICE), 40);
  return data;
}

const NOW = Date.UTC(2027, 0, 1);

/** A store whose chain index holds Alice's entries in seasons 1 and 2, synced at `syncedAt`. */
async function indexed(syncedAt?: number): Promise<{ store: Store; done: () => void }> {
  const directory = mkdtempSync(path.join(tmpdir(), 'notchx-league-'));
  const file = path.join(directory, 'notchx.db');
  const store = openStore(file);
  const database = new DatabaseSync(file);
  const rows = [
    ['config', 'config', new Uint8Array(1)],
    ['e1', 'entry', entryBytes(SEASON)],
    ['e2', 'entry', entryBytes(await seasonAddress(2))],
  ] as const;
  for (const [account, kind, data] of rows) {
    database
      .prepare(
        'INSERT INTO chain_accounts (address, program, kind, data, slot, seen_at) VALUES (?, ?, ?, ?, 1, 1)',
      )
      .run(account, 'program', kind, data);
  }
  if (syncedAt !== undefined) {
    database.prepare('INSERT INTO chain_sync (id, synced_at) VALUES (1, ?)').run(syncedAt);
  }
  database.close();
  return {
    store,
    done: () => {
      store.close();
      rmSync(directory, { recursive: true });
    },
  };
}

describe('storedLeagueChain', () => {
  it('reads the accounts apps/chain indexed', async () => {
    const { store, done } = await indexed(NOW - 60_000);
    const chain = storedLeagueChain(store, () => NOW);
    expect(chain.hasConfig()).toBe(true);
    expect(chain.entries(SEASON)).toMatchObject([{ address: 'e1', player: ALICE }]);
    expect(chain.seasons()).toStrictEqual([]);
    done();
  });

  it('refuses to read before the first snapshot, or once the index is stale', async () => {
    for (const syncedAt of [undefined, NOW - 16 * 60_000]) {
      // eslint-disable-next-line no-await-in-loop -- each case opens and closes its own store.
      const { store, done } = await indexed(syncedAt);
      expect(() => storedLeagueChain(store, () => NOW).hasConfig()).toThrow(/stale/);
      done();
    }
  });
});

const season = (status: Season['status'], startsAt: number) =>
  ({ status, startsAt }) as unknown as Season;
const receipt = (mint: string, postedAt: number) => ({ mint, postedAt }) as unknown as Receipt;

describe('openCallMints', () => {
  it('lists each token called since the earliest open season started, once', () => {
    const chain = {
      seasons: () => [season('settled', 0), season('open', 200), season('open', 100)],
      receipts: () => [receipt('old', 99), receipt('a', 100), receipt('b', 150), receipt('a', 250)],
    };
    expect(openCallMints(chain)).toStrictEqual(['a', 'b']);
  });

  it('lists nothing without an open season', () => {
    const chain = { seasons: () => [season('settled', 0)], receipts: () => [receipt('a', 1)] };
    expect(openCallMints(chain)).toStrictEqual([]);
  });
});
