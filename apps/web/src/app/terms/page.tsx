import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/SiteFooter';

export const metadata: Metadata = {
  title: 'Terms & Conditions',
  description: 'Terms of use and accuracy disclaimer for torn.travel, a free unofficial Torn City travel planner.',
};

export default function TermsPage() {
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
          <h1 className="text-2xl font-semibold tracking-tight text-[#eceef2]">Terms &amp; Conditions</h1>
          <p className="mt-1 text-[12px] text-[#7c8596]">Last updated: December 28, 2026</p>
        </div>

        <section className="space-y-2 rounded-lg border border-[#20242c] bg-[#111317] p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold text-[#eceef2]">1. Unofficial community tool</h2>
          <p className="text-[13px] text-[#9aa3b2]">
            torn.travel is a free, ad-free, independent fan tool built for Torn City players. It is not affiliated with,
            endorsed by, or sponsored by Torn Ltd. It never asks for your Torn password or automates in-game actions.
            All in-game actions remain solely your responsibility under Torn City&apos;s official Rules and Terms of Service.
          </p>
        </section>

        <section className="space-y-2 rounded-lg border border-[#20242c] bg-[#111317] p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold text-[#eceef2]">2. Estimates &amp; no warranty</h2>
          <p className="text-[13px] text-[#9aa3b2]">
            Foreign shop stocks, market prices, bazaar averages, trader payouts, and restock predictions are provided
            &ldquo;as is&rdquo; without warranty of any kind. Torn flight durations naturally vary by ±3%, global
            stock is shared across all players, and third-party feeds can lag. Always double-check live prices and
            stock in Torn before buying or flying.
          </p>
        </section>

        <section className="space-y-2 rounded-lg border border-[#20242c] bg-[#111317] p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold text-[#eceef2]">3. API keys &amp; acceptable use</h2>
          <p className="text-[13px] text-[#9aa3b2]">
            Use the lowest-privilege Torn API key that covers the features you want (<strong className="text-[#eceef2]">Limited</strong>{' '}
            or <strong className="text-[#eceef2]">Minimal</strong> is recommended over Full Access). Do not abuse,
            scrape, overload, or spam the public API or telemetry endpoint.
          </p>
        </section>

        <section className="space-y-2 rounded-lg border border-[#20242c] bg-[#111317] p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold text-[#eceef2]">4. Changes</h2>
          <p className="text-[13px] text-[#9aa3b2]">
            These terms and the <Link href="/privacy" className="text-[#93c5fd] hover:underline">Privacy Policy</Link>{' '}
            may be updated as features evolve (including the BETA two-way trading planner). Continued use after
            updates indicates acceptance.
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
