import { createMDX } from 'fumadocs-mdx/next';

import type { NextConfig } from 'next';

const SECURITY_HEADERS = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
];

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  // The section was called League before the product took the name Arena.
  redirects() {
    return Promise.resolve([
      { source: '/league', destination: '/arena', permanent: true },
      { source: '/league/:page', destination: '/arena/:page', permanent: true },
    ]);
  },
  reactStrictMode: true,
  images: { unoptimized: true },
  headers() {
    return Promise.resolve([{ source: '/:path*', headers: SECURITY_HEADERS }]);
  },
};

export default createMDX()(config);
