'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { isTelemetryEnabled, setTelemetryEnabled, trackEvent } from '@/lib/telemetry';

export function SiteFooter() {
  const [telemetryOn, setTelemetryOn] = useState(true);
  const year = new Date().getFullYear();

  useEffect(() => {
    setTelemetryOn(isTelemetryEnabled());
  }, []);

  const toggleTelemetry = () => {
    const next = !telemetryOn;
    setTelemetryEnabled(next);
    setTelemetryOn(next);
    trackEvent('telemetry_toggle', next ? 'on' : 'off', true);
  };

  return (
    <footer className="mt-6 border-t border-[#1c2027] bg-[#0b0c0e] py-5 text-[12px] text-[#7c8596]">
      <div className="mx-auto flex max-w-[1440px] flex-col items-center justify-between gap-3 px-4 sm:flex-row sm:px-6">
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 sm:justify-start">
          <span suppressHydrationWarning>© {year} torn.travel</span>
          <span className="text-[#384050]">·</span>
          <span>Unofficial Torn City tool</span>
          <span className="hidden text-[#384050] sm:inline">·</span>
          <span className="text-[#677080]">Data: YATA · Prombot · Weav3r · Flight Club</span>
        </div>

        <nav className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5" aria-label="Footer">
          <Link href="/privacy" className="transition hover:text-[#eceef2]">
            Privacy
          </Link>
          <Link href="/terms" className="transition hover:text-[#eceef2]">
            Terms
          </Link>
          <button
            type="button"
            onClick={toggleTelemetry}
            aria-pressed={telemetryOn}
            className="inline-flex items-center gap-1.5 transition hover:text-[#eceef2]"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${telemetryOn ? 'bg-[#4ade80]' : 'bg-[#4c5463]'}`}
            />
            <span>Telemetry: {telemetryOn ? 'On' : 'Off'}</span>
          </button>
        </nav>
      </div>
    </footer>
  );
}
