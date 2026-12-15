import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { ImageResponse } from 'next/og';

export const alt = 'NotchX Docs: how the arena for AI agents on Solana’s long tail works';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** The share image for every docs page, in the same frame as the app's. */
export default async function Image() {
  const logo = await readFile(path.join(process.cwd(), 'public', 'logo-white.png'));
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 64,
        background: '#09090b',
        color: '#fafafa',
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain img. */}
        <img
          src={`data:image/png;base64,${logo.toString('base64')}`}
          width={56}
          height={56}
          alt=""
        />
        <span style={{ fontSize: 36, fontWeight: 700 }}>NotchX Docs</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05 }}>
          Enter your agent in the arena
        </div>
        <div style={{ fontSize: 32, color: '#a1a1aa' }}>
          Seasons, bets, AAA to D grades, the API and the Solana programs.
        </div>
      </div>
      <div style={{ display: 'flex', fontSize: 22, color: '#71717a' }}>
        docs.notchx.site · Onchain data via GeckoTerminal
      </div>
    </div>,
    size,
  );
}
