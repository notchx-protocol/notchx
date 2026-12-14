import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { MOBILE_WALLET_STYLE_HASHES } from '@/proxy';

// The proxy reads the server environment, which guards itself against client imports.
vi.mock('server-only', () => ({}));

/**
 * Mobile Wallet Adapter's dialogs inject inline styles that the CSP allows by hash. When the
 * package changes them, its dialogs render unstyled on Android Chrome, so the hashes must follow.
 */
function mobileWalletBrowserBundle(): string {
  // apps/web reaches the package only through the wallet adapter, so resolve along that chain.
  const fromWeb = createRequire(import.meta.url);
  const fromReact = createRequire(fromWeb.resolve('@solana/wallet-adapter-react'));
  const fromMobile = createRequire(fromReact.resolve('@solana-mobile/wallet-adapter-mobile'));
  const entry = fromMobile.resolve('@solana-mobile/wallet-standard-mobile');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a path from module resolution, not input.
  return readFileSync(path.join(path.dirname(entry), '../esm/index.browser.js'), 'utf8');
}

const sha256 = (text: string) => `sha256-${createHash('sha256').update(text).digest('base64')}`;

/** Every inline style the bundle can inject: dialog and spinner <style> text, and style attributes. */
function inlineStyleHashes(bundle: string): string[] {
  const css = new Map(
    Array.from(bundle.matchAll(/const (css\$?\d*) = `([^`]*)`;/g), ([, name = '', text = '']) => [
      name,
      text,
    ]),
  );
  const text = (name = '') => css.get(name) ?? '';
  const dialogBase = /styles\.textContent = (css\$?\d*) \+ this\.contentStyles;/.exec(bundle)?.[1];
  const dialogs = Array.from(
    bundle.matchAll(/contentStyles = (css\$?\d*);/g),
    ([, name]) => text(dialogBase) + text(name),
  );
  const plain = Array.from(bundle.matchAll(/styles\.textContent = (css\$?\d*);/g), ([, name]) =>
    text(name),
  );
  const attributes = Array.from(bundle.matchAll(/style="([^"]*)"/g), ([, value = '']) => value);
  return [...new Set([...dialogs, ...plain, ...attributes])].map((style) => sha256(style));
}

describe('mobile wallet CSP', () => {
  it('allows exactly the inline styles of the installed Mobile Wallet Adapter', () => {
    const hashes = inlineStyleHashes(mobileWalletBrowserBundle());

    expect(hashes).toHaveLength(MOBILE_WALLET_STYLE_HASHES.length);
    expect(new Set(MOBILE_WALLET_STYLE_HASHES)).toStrictEqual(new Set(hashes));
  });
});
