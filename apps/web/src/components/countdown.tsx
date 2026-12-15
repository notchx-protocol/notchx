'use client';

import { useSyncExternalStore } from 'react';

import { Skeleton } from '@/components/skeleton';

function subscribeToSeconds(onTick: () => void): () => void {
  const timer = setInterval(onTick, 1000);
  return () => {
    clearInterval(timer);
  };
}

const unixSeconds = () => Math.floor(Date.now() / 1000);
const pad = (value: number) => String(value).padStart(2, '0');

/** The time left until `until` (Unix seconds) as hh:mm:ss, ticking every second; 00:00:00 after. */
export function Countdown({ until }: { readonly until: number }) {
  const now = useSyncExternalStore<number | null>(subscribeToSeconds, unixSeconds, () => null);
  if (now === null) {
    return <Skeleton className="h-[0.8em] w-[4.5em]" />;
  }
  const left = Math.max(0, until - now);
  const hours = Math.floor(left / 3600);
  const minutes = Math.floor((left % 3600) / 60);
  const seconds = left % 60;
  return (
    <time
      dateTime={`PT${String(hours)}H${String(minutes)}M${String(seconds)}S`}
      className="tabular-nums"
    >
      {pad(hours)}:{pad(minutes)}:{pad(seconds)}
    </time>
  );
}
