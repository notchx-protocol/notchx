import { describe, expect, it } from 'vitest';

import { attestationFields, chunks } from './attest.ts';

describe('attestationFields', () => {
  it('stores the score in tenths and the payload hash as bytes', () => {
    const fields = attestationFields(
      { runId: 7, asOf: '2026-12-13T00:00:00Z', sha256: '00ff'.repeat(16), methodology: 'v1' },
      { address: 'Mint', grade: 'BBB', score: 61.26 },
    );

    expect(fields).toStrictEqual({
      grade: 'BBB',
      score_x10: 613,
      run_id: 7,
      payload_sha256: Array.from({ length: 32 }, (_, index) => (index % 2 === 0 ? 0 : 255)),
      methodology: 'v1',
    });
  });
});

describe('chunks', () => {
  it('splits into groups of at most the given size', () => {
    expect(chunks([1, 2, 3, 4, 5, 6, 7], 5)).toStrictEqual([
      [1, 2, 3, 4, 5],
      [6, 7],
    ]);
    expect(chunks([], 5)).toStrictEqual([]);
  });
});
