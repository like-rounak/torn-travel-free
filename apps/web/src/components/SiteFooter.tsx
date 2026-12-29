'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { isTelemetryEnabled, setTelemetryEnabled, trackEvent } from '@/lib/telemetry';

const DATA_SOURCES: Array<{ label: string; href: string }> = [
  { label: 'YATA', href: 'https://yata.yt' },
  { label: 'Prombot', href: 'https://prombot.co.uk' },
  { label: 'Weav3r', href: 'https://weav3r.dev' },
  { label: 'Flight Club', href: 'https://tornflight.club' },
  { label: 'Torn Exchange', href: 'https://tornexchange.com' },
];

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
        <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 sm:justify-start">
          <span suppressHydrationWarning>© {year} torn.travel</span>
          <span className="text-[#384050]">·</span>
          <span>Unofficial Torn City tool</span>
          <span className="hidden text-[#384050] sm:inline">·</span>
          <span className="flex flex-wrap items-center justify-center gap-x-1.5 text-[#677080]">
            <span>Data:</span>
            {DATA_SOURCES.map((src, i) => (
              <span key={src.label} className="inline-flex items-center gap-1.5">
                {i > 0 && <span className="text-[#384050]">·</span>}
                <a
                  href={src.href}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-[#8e97a8] transition hover:text-[#eceef2] hover:underline"
                >
                  {src.label}
                </a>
              </span>
            ))}
          </span>
        </div>

        <nav className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5" aria-label="Footer">
          <Link href="/userscript" className="transition hover:text-[#eceef2]">
            Userscript
          </Link>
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
