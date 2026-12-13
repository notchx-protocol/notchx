import { SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, SolanaError } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { errorFields } from './log.ts';

describe('errorFields', () => {
  it('keeps a Solana error’s code and HTTP status but not its headers', () => {
    const error = new SolanaError(SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, {
      headers: new Headers({ 'x-secret': 'value' }),
      message: 'Too Many Requests',
      statusCode: 429,
    });

    expect(errorFields(error)).toMatchObject({
      code: SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR,
      statusCode: 429,
    });
    expect(JSON.stringify(errorFields(error))).not.toContain('value');
  });
});
