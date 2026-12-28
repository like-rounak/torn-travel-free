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
          <p className="mt-1 text-[12px] text-[#7c8596]">Last updated: December 27, 2026</p>
        </div>

        <section className="space-y-2 rounded-lg border border-[#20242c] bg-[#111317] p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold text-[#eceef2]">1. What never leaves your browser</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-[13px] text-[#9aa3b2]">
            <li>
              <strong className="text-[#eceef2]">Your Torn API key</strong> is stored exclusively in your
              browser&apos;s <code className="font-mono-num">localStorage</code> and sent directly to{' '}
              <code className="font-mono-num">api.torn.com</code>. It is never sent to our backend or database.
            </li>
            <li>
              <strong className="text-[#eceef2]">No account data</strong>: we never collect Torn usernames,
              player IDs, passwords, faction names, wallet cash, or raw inventory contents.
            </li>
            <li>
              <strong className="text-[#eceef2]">No ad or tracking cookies</strong>: we use zero advertising
              networks and zero cross-site cookies. Your settings stay in <code className="font-mono-num">localStorage</code>.
            </li>
          </ul>
        </section>

        <section className="space-y-3 rounded-lg border border-[#20242c] bg-[#111317] p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold text-[#eceef2]">
            2. Anonymous telemetry &amp; trip accuracy (default ON, toggleable)
          </h2>
          <p className="text-[13px] text-[#9aa3b2]">
            To keep predictions accurate and learn which features help players most without asking for surveys,
            torn.travel sends tiny anonymous counters (e.g., BETA toggle, copy/CSV clicks) and — for users with a
            Limited+ key — an anonymous outcome comparing the suggested item against what was actually bought abroad.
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
          <h2 className="text-[15px] font-semibold text-[#eceef2]">3. Data retention &amp; security</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-[13px] text-[#9aa3b2]">
            <li>Anonymous trip outcomes are automatically deleted after 30 days (capped at 50,000 rows).</li>
            <li>Daily feature click totals are deleted after 365 days and never store IP addresses or user IDs.</li>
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
          <h2 className="text-[15px] font-semibold text-[#eceef2]">4. Public market data credits</h2>
          <p className="text-[13px] text-[#9aa3b2]">
            Foreign stock and pricing feeds are sourced from community services: YATA, Prombot, Weav3r, Flight Club,
            Torn Exchange, and the official Torn API.
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
