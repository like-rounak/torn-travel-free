import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'torn.travel — Torn City Route Planner',
    short_name: 'torn.travel',
    description:
      'Free, minimalist Torn City Travel 2.0 route planner with stock predictions, live two-way trading, and local-only API key privacy.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0b0c0e',
    theme_color: '#0b0c0e',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
