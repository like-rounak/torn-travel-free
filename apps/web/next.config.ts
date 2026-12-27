import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@torn-travel/core'],
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'www.torn.com',
        pathname: '/images/items/**',
      },
    ],
  },
};

export default nextConfig;
