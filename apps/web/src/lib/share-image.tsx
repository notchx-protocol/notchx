import 'server-only';

import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { ImageResponse } from 'next/og';

import type { ReactNode } from 'react';

export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 };

/**
 * Third-party text (token names and symbols) without combining marks. A mark the font lacks on a
 * letter it has makes the renderer register its fallback fonts again on every render.
 */
export const shareText = (text: string) => text.normalize('NFC').replaceAll(/\p{M}/gu, '');

/** The white logo as a data URL; share images cannot fetch from the app itself. */
async function logoDataUrl(): Promise<string> {
  const logo = await readFile(path.join(process.cwd(), 'public', 'logo-white.png'));
  return `data:image/png;base64,${logo.toString('base64')}`;
}

/** Brand frame shared by every share image: logo top-left, attribution at the bottom. */
export async function shareImage(children: ReactNode): Promise<ImageResponse> {
  const logo = await logoDataUrl();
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
        <img src={logo} width={56} height={56} alt="" />
        <span style={{ fontSize: 36, fontWeight: 700 }}>NotchX</span>
      </div>
      {children}
      <div style={{ display: 'flex', fontSize: 22, color: '#71717a' }}>
        Onchain data via GeckoTerminal · Grades computed by NotchX, not investment advice
      </div>
    </div>,
    SHARE_IMAGE_SIZE,
  );
}
