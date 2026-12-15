/**
 * How long the engine waits before its first run, so a restart (every deploy) keeps the cadence
 * instead of adding a run: at once without an earlier run or when one is due, else until the last
 * run is an interval old. A last run in the future (a clock change) waits one interval at most.
 */
export function firstDelayMs(
  lastRunEndedAt: string | undefined,
  now: number,
  intervalMs: number,
): number {
  if (lastRunEndedAt === undefined) {
    return 0;
  }
  const elapsed = now - Date.parse(lastRunEndedAt);
  return Number.isNaN(elapsed) ? 0 : Math.min(intervalMs, Math.max(0, intervalMs - elapsed));
}
