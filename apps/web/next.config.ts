import type { NextConfig } from 'next';

/** Content-Security-Policy is set per request in src/proxy.ts, with a nonce. */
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
  reactStrictMode: true,
  typedRoutes: true,
  // The app renders plain <img> under its CSP, so nothing needs /_next/image. Left on, it would
  // keep a disk-cache entry for every path anyone asks it to resize.
  images: { unoptimized: true },
  headers() {
    return Promise.resolve([{ source: '/:path*', headers: SECURITY_HEADERS }]);
  },
  redirects() {
    return Promise.resolve([
      // The league moved to the home page when it became the product.
      { source: '/league', destination: '/', permanent: true },
      // Documentation moved to its own site.
      { source: '/methodology', destination: 'https://docs.notchx.site/ratings', permanent: true },
      { source: '/developers', destination: 'https://docs.notchx.site/api', permanent: true },
    ]);
  },
};

export default config;
