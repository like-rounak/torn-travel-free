import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Smartphone, Terminal } from 'lucide-react';
import { UserscriptInstallClient } from '@/components/UserscriptInstallClient';
import { SiteFooter } from '@/components/SiteFooter';
import meta from '@/lib/userscript-meta.json';

export const metadata: Metadata = {
  title: 'Userscript & Torn PDA — torn.travel Free',
  description:
    'Install the standalone, rule-safe torn.travel Free V3 userscript for Torn Web (Tampermonkey/Violentmonkey) and Torn PDA (iOS/Android).',
};

export default function UserscriptPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#0b0c0e] text-[#eceef2]">
      <header className="border-b border-[#20242c] bg-[#0b0c0e]">
        <div className="mx-auto flex h-[52px] max-w-[960px] items-center justify-between px-4 sm:px-6">
          <Link href="/" className="text-[15px] font-semibold tracking-tight hover:opacity-85">
            torn<span className="text-[#4c5463]">.</span>travel
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[12px] text-[#9aa3b2] transition hover:text-[#eceef2]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to planner</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[960px] flex-1 space-y-6 px-4 py-8 sm:px-6">
        <section className="space-y-3 rounded-xl border border-[#20242c] bg-[#111317] p-6">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">torn.travel Free Userscript</h1>
            <span className="rounded-full border border-[#282d38] bg-[#16191f] px-2 py-0.5 font-mono-num text-[11px] text-[#9aa3b2]">
              v{meta.version} · {meta.sizeKb} kB
            </span>
          </div>
          <p className="max-w-2xl text-[13px] text-[#9aa3b2]">
            A standalone, zero-dependency overlay for Torn Web and Torn PDA. Shares the exact V3
            Weibull &amp; conformal prediction engine from the web planner inside an isolated Shadow DOM
            drawer — zero clashes with TornTools or YATA.
          </p>
          <UserscriptInstallClient installUrl="/userscript/torn-travel-free.user.js" sha256={meta.sha256} />
        </section>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <section className="space-y-2.5 rounded-xl border border-[#20242c] bg-[#111317] p-5">
            <div className="flex items-center gap-2 text-[14px] font-semibold">
              <Terminal className="h-4 w-4 text-[#93c5fd]" />
              <span>Desktop (Tampermonkey / Violentmonkey)</span>
            </div>
            <ol className="list-inside list-decimal space-y-1.5 text-[13px] text-[#9aa3b2]">
              <li>Click <strong className="text-[#eceef2]">Install userscript</strong> above.</li>
              <li>Confirm installation in your manager (auto-updates enabled).</li>
              <li>Visit Travel Agency, Abroad Shop, City Shop, or Item Market.</li>
              <li>Optionally paste a <strong className="text-[#eceef2]">Limited</strong> key inside Settings.</li>
            </ol>
          </section>

          <section className="space-y-2.5 rounded-xl border border-[#20242c] bg-[#111317] p-5">
            <div className="flex items-center gap-2 text-[14px] font-semibold">
              <Smartphone className="h-4 w-4 text-[#4ade80]" />
              <span>Torn PDA (iOS / Android)</span>
            </div>
            <ol className="list-inside list-decimal space-y-1.5 text-[13px] text-[#9aa3b2]">
              <li>Copy the install URL above.</li>
              <li>Open <strong className="text-[#eceef2]">Settings → Advanced Browser → Manage Scripts → +</strong>.</li>
              <li>Paste the URL (or file contents) and save.</li>
              <li>PDA automatically fills <code className="text-[#c9d0dc]">###PDA-APIKEY###</code> locally.</li>
            </ol>
          </section>
        </div>

        <section className="space-y-3 rounded-xl border border-[#20242c] bg-[#111317] p-5">
          <h2 className="text-[14px] font-semibold">Torn Scripting Rules &amp; Security Guarantees</h2>
          <ul className="grid grid-cols-1 gap-2 text-[13px] text-[#9aa3b2] sm:grid-cols-2">
            {[
              'Read-only advice + manual Fill qty pre-fill only',
              'Zero auto-buying, auto-flying, or auto-selling',
              'Zero .click() / .submit() / window.location redirects',
              'Zero innerHTML, eval(), external CDNs, ads, or telemetry',
              'Active-tab polling ≤ 1×/min with ETag 304 caching',
              'Stops on Torn fatal error codes #1, #2, #10, #13, #18',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4ade80]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
