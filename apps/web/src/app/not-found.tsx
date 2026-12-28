import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Page not found',
  description: 'The requested page could not be found on torn.travel.',
};

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#0b0c0e] px-4 text-center">
      <div className="w-full max-w-md rounded-lg border border-[#20242c] bg-[#111317] p-6">
        <p className="font-mono-num text-[12px] text-[#7c8596]">HTTP 404</p>
        <h1 className="mt-2 text-xl font-semibold text-[#eceef2]">Flight not found</h1>
        <p className="mt-2 text-[13px] text-[#9aa3b2]">
          That route doesn&apos;t exist on torn.travel. Head back to the planner to pick your next destination.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <Link
            href="/"
            className="rounded bg-[#eceef2] px-4 py-2 text-[13px] font-medium text-[#0b0c0e] hover:bg-white"
          >
            Open planner
          </Link>
          <Link
            href="/privacy"
            className="rounded border border-[#282d38] bg-[#16191f] px-4 py-2 text-[13px] text-[#9aa3b2] hover:text-[#eceef2]"
          >
            Privacy
          </Link>
        </div>
      </div>
    </main>
  );
}
