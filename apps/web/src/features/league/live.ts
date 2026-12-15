'use client';

import { createSolanaRpc } from '@solana/kit';
import { useEffect, useState, useSyncExternalStore } from 'react';

import {
  accountBytes,
  decodeSeason,
  entryAddress,
  lockAt,
  SETTLE_WINDOW_SECONDS,
} from '@notchx/programs';
import type { Season } from '@notchx/programs';

import type { Address } from '@solana/kit';

/** Where a season stands for a player. */
export type Phase = 'open' | 'locked' | 'scoring' | 'settled' | 'refunding';

/**
 * `status` is the season's state on Solana. An open season takes entries and bets until its
 * halfway point, then runs locked; past its end it is being scored, and past the settlement
 * window it refunds, though nobody has closed it on Solana.
 */
export function seasonPhase(
  status: Season['status'],
  times: Pick<Season, 'startsAt' | 'endsAt'>,
  now: number | null,
): Phase {
  if (status !== 'open') {
    return status;
  }
  if (now === null || now < lockAt(times)) {
    return 'open';
  }
  if (now < times.endsAt) {
    return 'locked';
  }
  return now >= times.endsAt + SETTLE_WINDOW_SECONDS ? 'refunding' : 'scoring';
}

export function timeLeft(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours > 0 ? `${String(hours)} h ${String(minutes)} min` : `${String(minutes)} min`;
}

const TICK_SECONDS = 30;

function subscribeToClock(onTick: () => void): () => void {
  const timer = setInterval(onTick, TICK_SECONDS * 1000);
  return () => {
    clearInterval(timer);
  };
}

/** Unix seconds, rounded down to the tick so every read within a tick agrees. */
const clockSnapshot = () => Math.floor(Date.now() / 1000 / TICK_SECONDS) * TICK_SECONDS;

/** The time in Unix seconds, every 30 seconds; null while rendering on the server. */
export function useNow(): number | null {
  return useSyncExternalStore<number | null>(subscribeToClock, clockSnapshot, () => null);
}

interface LiveSeason {
  readonly season?: Season | undefined;
  /** Undefined until read, or without a player. */
  readonly hasJoined?: boolean | undefined;
}

async function readSeason(
  rpcUrl: string,
  season: Address,
  player: Address | undefined,
): Promise<LiveSeason | undefined> {
  try {
    const entry = player === undefined ? [] : [await entryAddress(season, player)];
    const { value } = await createSolanaRpc(rpcUrl)
      .getMultipleAccounts([season, ...entry], { encoding: 'base64' })
      .send();
    const [seasonAccount, entryAccount] = value;
    return {
      season:
        seasonAccount === null || seasonAccount === undefined
          ? undefined
          : decodeSeason(season, accountBytes(seasonAccount.data[0])),
      hasJoined: player === undefined ? undefined : entryAccount !== null,
    };
  } catch {
    // The panel falls back to the hourly figures from the API.
    return undefined;
  }
}

/**
 * The season live from Solana, and whether `player` has an entry, read again on every `tick`;
 * `refresh` reads at once.
 */
export function useSeason(
  rpcUrl: string,
  season: Address,
  player: Address | undefined,
  tick: number | null,
) {
  // Undefined until the first read answers; a failed read keeps the last one.
  const [state, setState] = useState<LiveSeason>();
  const [reads, setReads] = useState(0);
  useEffect(() => {
    let isCurrent = true;
    void readSeason(rpcUrl, season, player).then((next) => {
      if (isCurrent) {
        setState((last) => next ?? last ?? {});
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [rpcUrl, season, player, reads, tick]);
  return {
    ...state,
    isLoading: state === undefined,
    refresh: () => {
      setReads((count) => count + 1);
    },
  };
}
