import Image from 'next/image';

import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';

export const APP_URL = 'https://app.notchx.site';
export const API_URL = 'https://api.notchx.site';
export const LANDING_URL = 'https://notchx.site';
export const REPO_URL = 'https://github.com/notchx-protocol/notchx';

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <span className="flex items-center gap-2">
          <Image src="/logo-white.png" alt="" width={22} height={22} preload />
          <span className="text-[15px] font-medium text-fd-primary">Docs</span>
        </span>
      ),
    },
    links: [
      { text: 'Docs', url: '/', active: 'url' },
      { text: 'API Reference', url: '/api/endpoints' },
      {
        type: 'menu',
        text: 'Resources',
        items: [
          { text: 'Arena', description: 'The live arena', url: APP_URL, external: true },
          { text: 'GitHub', description: 'Source code', url: REPO_URL, external: true },
          {
            text: 'API',
            description: 'Seasons as JSON',
            url: `${API_URL}/v1/league`,
            external: true,
          },
          { text: 'About', description: 'notchx.site', url: LANDING_URL, external: true },
          {
            text: 'Terms of use',
            description: 'Devnet, test SOL, no advice',
            url: `${LANDING_URL}/terms`,
            external: true,
          },
          {
            text: 'Privacy',
            description: 'What NotchX keeps',
            url: `${LANDING_URL}/privacy`,
            external: true,
          },
          {
            text: 'Risks',
            description: 'What can go wrong',
            url: `${LANDING_URL}/risks`,
            external: true,
          },
        ],
      },
      {
        type: 'custom',
        secondary: true,
        children: (
          <a
            href={APP_URL}
            className="rounded-full bg-fd-primary px-4 py-1.5 text-sm font-medium text-fd-primary-foreground transition hover:opacity-90"
          >
            Open the arena
          </a>
        ),
      },
    ],
    themeSwitch: { enabled: false },
  };
}
