import { describe, expect, it } from 'vitest';

import { firstDelayMs } from './schedule.ts';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-15T11:30:00.000Z');

describe('firstDelayMs', () => {
  it('runs at once when there is no earlier run', () => {
    expect(firstDelayMs(undefined, NOW, HOUR)).toBe(0);
  });

  it('waits until the last run is an interval old', () => {
    expect(firstDelayMs('2026-12-15T11:05:00.000Z', NOW, HOUR)).toBe(35 * 60_000);
  });

  it('runs at once when a run is due or overdue', () => {
    expect(firstDelayMs('2026-12-15T10:30:00.000Z', NOW, HOUR)).toBe(0);
    expect(firstDelayMs('2026-12-14T08:00:00.000Z', NOW, HOUR)).toBe(0);
  });

  it('waits one interval at most when the last run is in the future', () => {
    expect(firstDelayMs('2026-12-15T13:00:00.000Z', NOW, HOUR)).toBe(HOUR);
  });

  it('runs at once when the timestamp cannot be read', () => {
    expect(firstDelayMs('not a date', NOW, HOUR)).toBe(0);
  });
});
