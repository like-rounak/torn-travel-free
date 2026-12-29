import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/SiteFooter';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description:
    'How torn.travel handles your Torn API key (local-only in your browser) and anonymous, PII-free telemetry.',
};

const EXAMPLE_PAYLOAD = `{
  "kind": "trip_outcome",
  "countryCode": "uni",
  "suggestedItemId": 266,
  "actualItemId": 267,
  "outcome": "miss_replaced",
  "predictedStockBucket": "26-100",
  "dataAgeBucket": "3-5m",
  "plannerMode": "classic",
  "travelMethod": "airstrip",
  "timeBucketIso": "2026-12-27T12:15:00.000Z"
}`;

export default function PrivacyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#0b0c0e]">
      <header className="sticky top-0 z-20 border-b border-[#20242c] bg-[#0b0c0e]/92 backdrop-blur">
        <div className="mx-auto flex h-[52px] max-w-3xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="text-[15px] font-semibold tracking-tight text-[#eceef2] hover:opacity-90">
            torn<span className="text-[#4c5463]">.</span>travel
          </Link>
          <Link href="/" className="text-[12px] text-[#9aa3b2] hover:text-[#eceef2]">
            Back to planner
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-8 text-[14px] leading-relaxed text-[#c9d0dc] sm:px-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#eceef2]">Privacy Policy</h1>
          <p className="mt-1 text-[12px] text-[#7c8596]">Last updated: December 28, 2026</p>
        </div>

        <section className="space-y-2 rounded-lg border border-[#20242c] bg-[#111317] p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold text-[#eceef2]">1. What never leaves your browser</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-[13px] text-[#9aa3b2]">
            <li>
              <strong className="text-[#eceef2]">Your Torn API key</strong> is stored exclusively in your
              browser&apos;s <code className="font-mono-num">localStorage</code> and sent directly to{' '}
              <code className="font-mono-num">api.torn.com</code>. Regular user keys are never sent to our backend,
              stored in any database, or shared with anyone else. (The private <code className="font-mono-num">/admin</code>{' '}
              dashboard verifies the site operator&apos;s own key server-side solely to check Torn ID #3815420, without storing or logging it.)
            </li>
            <li>
              <strong className="text-[#eceef2]">No passwords or manual IDs</strong>: we never ask for your Torn
              password, username, or player ID, and never retain faction names, wallet cash, or raw inventory contents.
            </li>
            <li>
              <strong className="text-[#eceef2]">No ads, paywalls, or tracking cookies</strong>: torn.travel is free,
              runs zero advertising networks, and uses zero cross-site cookies. Your settings stay in{' '}
              <code className="font-mono-num">localStorage</code>.
            </li>
          </ul>
        </section>

        <section className="space-y-2 rounded-lg border border-[#20242c] bg-[#111317] p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold text-[#eceef2]">2. Torn API access levels &amp; selections</h2>
          <p className="text-[13px] text-[#9aa3b2]">
            Polling runs only while your tab is active (at most once per 60 seconds, ~4 calls/min — well below
            Torn&apos;s 100 req/min limit) and stops automatically if Torn reports an invalid, paused, inactive, or
            fedded key. Access levels supported:
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-[13px] text-[#9aa3b2]">
            <li>
              <strong className="text-[#eceef2]">Public Only</strong>:{' '}
              <code className="font-mono-num">key/info</code>, <code className="font-mono-num">user/profile,basic</code>{' '}
              (location &amp; status).
            </li>
            <li>
              <strong className="text-[#eceef2]">Minimal</strong> (adds):{' '}
              <code className="font-mono-num">travel,perks,bars,cooldowns</code>,{' '}
              <code className="font-mono-num">v2/user/organizedcrime</code>,{' '}
              <code className="font-mono-num">v2/faction/rankedwars</code> (exact timers &amp; cooldown icons).
            </li>
            <li>
              <strong className="text-[#eceef2]">Limited</strong> (recommended; adds):{' '}
              <code className="font-mono-num">money</code>,{' '}
              <code className="font-mono-num">v2/user/travelinventory</code> (cash on hand &amp; travel bag slots).
              A Full Access key grants no extra features.
            </li>
          </ul>
        </section>

        <section className="space-y-3 rounded-lg border border-[#20242c] bg-[#111317] p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold text-[#eceef2]">
            3. Anonymous telemetry &amp; trip accuracy (default ON, toggleable)
          </h2>
          <p className="text-[13px] text-[#9aa3b2]">
            To keep predictions accurate and learn which features help players most without asking for surveys,
            torn.travel sends tiny anonymous counters (e.g., BETA toggle, copy/CSV clicks) and — for users with a
            Limited access key — an anonymous outcome comparing the suggested item against what was actually bought abroad.
            All timestamps are floored to 15-minute UTC buckets, and stock/age values are bucketed ranges.
          </p>
          <pre className="font-mono-num overflow-x-auto rounded border border-[#20242c] bg-[#0b0c0e] p-3 text-[11px] text-[#93c5fd]">
            {EXAMPLE_PAYLOAD}
          </pre>
          <p className="text-[13px] text-[#9aa3b2]">
            You can turn this <strong className="text-[#eceef2]">OFF</strong> at any time using the toggle in the
            footer, the privacy banner, or the <strong className="text-[#eceef2]">API key</strong> modal.
          </p>
        </section>

        <section className="space-y-2 rounded-lg border border-[#20242c] bg-[#111317] p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold text-[#eceef2]">4. Data retention, access &amp; security</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-[13px] text-[#9aa3b2]">
            <li>Anonymous trip outcomes are automatically deleted after 30 days (capped at 50,000 rows).</li>
            <li>Daily feature click totals are deleted after 365 days and never store IP addresses or user IDs.</li>
            <li>
              Aggregate telemetry tables are locked behind Row Level Security and viewable solely by the site
              operator; no third party receives user or telemetry data.
            </li>
            <li>
              Strict Content-Security-Policy headers restrict browser requests to this site,{' '}
              <code className="font-mono-num">api.torn.com</code>, and our anonymous telemetry relay.
            </li>
            <li>
              When Cloudflare Web Analytics is enabled, it records cookieless aggregate pageviews and Core Web Vitals
              only.
            </li>
          </ul>
        </section>

        <section className="space-y-2 rounded-lg border border-[#20242c] bg-[#111317] p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold text-[#eceef2]">5. Public market data integrations</h2>
          <p className="text-[13px] text-[#9aa3b2]">
            Public foreign stock and pricing feeds are fetched server-side from community services: YATA, Prombot,
            Weav3r, Flight Club, Torn Exchange, and the official Torn API. Your personal API key is never sent to any
            of these third-party services.
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
