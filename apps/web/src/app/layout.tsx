import type { Metadata, Viewport } from 'next';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import Script from 'next/script';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const jetbrains = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://torn-travel-free.vercel.app';
const CF_ANALYTICS_TOKEN = process.env.NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'torn.travel — Torn City Route Planner',
    template: '%s · torn.travel',
  },
  description:
    'Free, minimalist Torn City Travel 2.0 route planner with stock predictions, live two-way trading, and local-only API key privacy.',
  openGraph: {
    type: 'website',
    siteName: 'torn.travel',
    title: 'torn.travel — Torn City Route Planner',
    description:
      'Free Travel 2.0 route planner with stock predictions, live two-way trading, and zero-DB API key privacy.',
    url: '/',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'torn.travel — Torn City Route Planner',
    description:
      'Free Travel 2.0 route planner with stock predictions, live two-way trading, and zero-DB API key privacy.',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
};

export const viewport: Viewport = {
  themeColor: '#0b0c0e',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${inter.variable} ${jetbrains.variable}`}>
      <body className="overflow-x-clip font-[family-name:var(--font-inter)] antialiased selection:bg-white/15 selection:text-white">
        {children}
        <Analytics />
        <SpeedInsights />
        {CF_ANALYTICS_TOKEN && (
          <Script
            defer
            src="https://static.cloudflareinsights.com/beacon.min.js"
            data-cf-beacon={JSON.stringify({ token: CF_ANALYTICS_TOKEN })}
            strategy="afterInteractive"
          />
        )}
      </body>
    </html>
  );
}
