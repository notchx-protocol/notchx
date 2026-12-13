import { describe, expect, it } from 'vitest';

import { tokenLinks } from './token-links';

const METADATA = {
  imageUrl: null,
  largeImageUrl: null,
  websites: [
    'https://www.token.example/',
    'https://x.com/i/communities/123',
    'https://x.com/token',
    'https://t.me/token_chat',
  ],
  twitterHandle: 'token',
  telegramHandle: null,
  discordUrl: 'https://discord.gg/token',
  farcasterUrl: null,
  description: null,
  categories: [],
  coingeckoCoinId: 'token',
  gtVerified: false,
};

describe('tokenLinks', () => {
  it('lists project links first, then independent ones', () => {
    expect(
      tokenLinks('Mint', METADATA).map(({ label, isProjectLink }) => [label, isProjectLink]),
    ).toStrictEqual([
      ['token.example', true],
      ['X community', true],
      ['Telegram', true],
      ['@token', true],
      ['Discord', true],
      ['GeckoTerminal', false],
      ['CoinGecko', false],
      ['Solana Explorer', false],
    ]);
  });

  it('links GeckoTerminal and Solana Explorer by mint, even without metadata', () => {
    expect(tokenLinks('Mint', null)).toStrictEqual([
      {
        href: 'https://www.geckoterminal.com/solana/tokens/Mint',
        label: 'GeckoTerminal',
        brand: 'geckoterminal',
        isProjectLink: false,
      },
      {
        href: 'https://explorer.solana.com/address/Mint',
        label: 'Solana Explorer',
        brand: 'solana',
        isProjectLink: false,
      },
    ]);
  });
});
