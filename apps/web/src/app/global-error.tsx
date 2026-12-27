'use client';

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en" className="dark">
      <body className="flex min-h-screen items-center justify-center bg-[#0b0c0e] p-4 text-[#eceef2]">
        <div className="w-full max-w-md rounded-lg border border-[#20242c] bg-[#111317] p-6 text-center">
          <h1 className="text-lg font-semibold">Application error</h1>
          <p className="mt-2 text-sm text-[#9aa3b2]">
            Please reload the planner. Your browser-stored key and settings are safe.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-5 rounded bg-[#eceef2] px-4 py-2 text-sm font-medium text-[#0b0c0e]"
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
