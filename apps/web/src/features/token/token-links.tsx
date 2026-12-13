import { BrandIcon } from '@/components/brand-icon';
import type { TokenMetadata } from '@notchx/store';

import type { Brand } from '@/components/brand-icon';

interface TokenLink {
  readonly href: string;
  readonly label: string;
  readonly brand: Brand;
  /** Links the project supplied, unvetted unless GT Verified. */
  readonly isProjectLink: boolean;
}

const CHIP =
  'inline-flex h-8 items-center gap-2 rounded-lg bg-white/5 px-3 text-[13px] text-white/80 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-white';

/** Projects often list social profiles as websites; those get their brand instead. */
const SOCIAL_HOSTS = new Map<string, { brand: Brand; label: string }>([
  ['x.com', { brand: 'x', label: 'X' }],
  ['twitter.com', { brand: 'x', label: 'X' }],
  ['t.me', { brand: 'telegram', label: 'Telegram' }],
  ['discord.gg', { brand: 'discord', label: 'Discord' }],
  ['discord.com', { brand: 'discord', label: 'Discord' }],
  ['warpcast.com', { brand: 'farcaster', label: 'Farcaster' }],
  ['farcaster.xyz', { brand: 'farcaster', label: 'Farcaster' }],
]);

function linkKey(href: string): string {
  return href.toLowerCase().replace(/\/$/, '');
}

function websiteLink(href: string): { label: string; brand: Brand } {
  const url = new URL(href);
  const host = url.hostname.replace(/^www\./, '');
  const social = SOCIAL_HOSTS.get(host);
  if (social === undefined) {
    return { label: host, brand: 'website' };
  }
  return url.pathname.includes('/communities/') ? { ...social, label: 'X community' } : social;
}

/** The project's links, then where to check the token independently. */
export function tokenLinks(
  address: string,
  metadata: TokenMetadata | null,
  mainPoolAddress: string | null,
): TokenLink[] {
  const social: TokenLink[] = [];
  if (metadata?.twitterHandle) {
    const handle = metadata.twitterHandle;
    social.push({
      href: `https://x.com/${handle}`,
      label: `@${handle}`,
      brand: 'x',
      isProjectLink: true,
    });
  }
  if (metadata?.telegramHandle) {
    const href = `https://t.me/${metadata.telegramHandle}`;
    social.push({ href, label: 'Telegram', brand: 'telegram', isProjectLink: true });
  }
  if (metadata?.discordUrl) {
    social.push({
      href: metadata.discordUrl,
      label: 'Discord',
      brand: 'discord',
      isProjectLink: true,
    });
  }
  if (metadata?.farcasterUrl) {
    const href = metadata.farcasterUrl;
    social.push({ href, label: 'Farcaster', brand: 'farcaster', isProjectLink: true });
  }
  // Websites that repeat a social profile are dropped: the profile's chip says more.
  const profiles = new Set(social.map(({ href }) => linkKey(href)));
  const websites = (metadata?.websites ?? [])
    .filter((href) => !profiles.has(linkKey(href)))
    .map((href) => ({ href, ...websiteLink(href), isProjectLink: true }));

  const links: TokenLink[] = [...websites, ...social];
  const add = (href: string, label: string, brand: Brand) => {
    links.push({ href, label, brand, isProjectLink: false });
  };
  if (mainPoolAddress !== null) {
    add(
      `https://www.geckoterminal.com/solana/pools/${mainPoolAddress}`,
      'GeckoTerminal',
      'geckoterminal',
    );
  }
  if (metadata?.coingeckoCoinId) {
    const id = encodeURIComponent(metadata.coingeckoCoinId);
    add(`https://www.coingecko.com/en/coins/${id}`, 'CoinGecko', 'coingecko');
  }
  add(`https://explorer.solana.com/address/${address}`, 'Solana Explorer', 'solana');
  return links;
}

export function TokenLinks({ links }: { readonly links: readonly TokenLink[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {links.map((link) => (
        <li key={link.href}>
          <a
            href={link.href}
            target="_blank"
            rel={link.isProjectLink ? 'noopener noreferrer nofollow ugc' : 'noopener noreferrer'}
            className={CHIP}
          >
            <BrandIcon brand={link.brand} />
            {link.label}
          </a>
        </li>
      ))}
    </ul>
  );
}
