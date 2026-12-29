import type { NextConfig } from 'next';

const workerOrigin = (() => {
  const raw =
    process.env.NEXT_PUBLIC_WORKER_TELEMETRY_URL ||
    'https://torn-poller-cloudflare.rounaksaha13.workers.dev/telemetry';
  try {
    return new URL(raw).origin;
  } catch {
    return 'https://torn-poller-cloudflare.rounaksaha13.workers.dev';
  }
})();

const isDev = process.env.NODE_ENV !== 'production';

// Strict CSP proving to Torn players their API key can only go to api.torn.com.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} https://static.cloudflareinsights.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://www.torn.com https://profileimages.torn.com",
  "font-src 'self' data:",
  `connect-src 'self' https://api.torn.com ${workerOrigin} https://cloudflareinsights.com`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' },
  ...(isDev
    ? []
    : [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' }]),
];

const nextConfig: NextConfig = {
  transpilePackages: ['@torn-travel/core'],
  poweredByHeader: false,
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'www.torn.com',
        pathname: '/images/items/**',
      },
      {
        protocol: 'https',
        hostname: 'profileimages.torn.com',
        pathname: '/**',
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
      {
        source: '/userscript/torn-travel-free.user.js',
        headers: [
          { key: 'Content-Type', value: 'text/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'public, max-age=300, stale-while-revalidate=600' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
    ];
  },
};

export default nextConfig;
