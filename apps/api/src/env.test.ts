import { describe, expect, it } from 'vitest';

import { loadEnv } from './env.ts';

describe('loadEnv', () => {
  it('treats blank values as unset, as in a copied .env.example', () => {
    const env = loadEnv({ DATABASE_PATH: '', TRACK_RECORD_FROM_RUN: '' });

    expect(env.DATABASE_PATH).toMatch(/data[/\\]notchx\.db$/);
    expect(env.TRACK_RECORD_FROM_RUN).toBe(1);
  });

  it('rejects a track record start below run 1', () => {
    expect(() => loadEnv({ TRACK_RECORD_FROM_RUN: '0' })).toThrow(/TRACK_RECORD_FROM_RUN/);
  });
});
