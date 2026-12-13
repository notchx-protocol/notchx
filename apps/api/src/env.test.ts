import { describe, expect, it } from 'vitest';

import { loadEnv } from './env.ts';

describe('loadEnv', () => {
  it('treats blank values as unset, as in a copied .env.example', () => {
    const env = loadEnv({ DATABASE_PATH: '' });

    expect(env.DATABASE_PATH).toMatch(/data[/\\]notchx\.db$/);
  });
});
