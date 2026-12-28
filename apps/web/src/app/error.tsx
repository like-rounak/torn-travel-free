'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { trackEvent } from '@/lib/telemetry';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    trackEvent('client_error', 'route_boundary');
    if (process.env.NODE_ENV !== 'production') {
      console.error(error);
    }
  }, [error]);

  return (
    <main className="flex min-h-[75vh] flex-col items-center justify-center px-4 text-center">
      <div className="w-full max-w-md rounded-lg border border-[#20242c] bg-[#111317] p-6">
        <p className="font-mono-num text-[12px] text-[#f87171]">Unexpected error</p>
        <h1 className="mt-2 text-lg font-semibold text-[#eceef2]">Something went wrong</h1>
        <p className="mt-2 text-[13px] text-[#9aa3b2]">
          Your local API key and settings remain untouched in this browser.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={reset}
            className="rounded bg-[#eceef2] px-4 py-2 text-[13px] font-medium text-[#0b0c0e] hover:bg-white"
          >
            Try again
          </button>
          <Link
            href="/"
            className="rounded border border-[#282d38] bg-[#16191f] px-4 py-2 text-[13px] text-[#eceef2] hover:border-[#3d4452]"
          >
            Back to planner
          </Link>
        </div>
      </div>
    </main>
  );
}
