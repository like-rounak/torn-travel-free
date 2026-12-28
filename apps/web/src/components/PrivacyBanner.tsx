'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  PRIVACY_BANNER_KEY,
  setTelemetryEnabled,
  trackEvent,
} from '@/lib/telemetry';

export function PrivacyBanner({
  onTelemetryChange,
}: {
  onTelemetryChange?: (enabled: boolean) => void;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (!localStorage.getItem(PRIVACY_BANNER_KEY)) {
        setVisible(true);
      }
    } catch {
      // ignore
    }
  }, []);

  if (!visible) return null;

  const dismiss = (keepTelemetryOn: boolean) => {
    try {
      localStorage.setItem(PRIVACY_BANNER_KEY, '1');
    } catch {
      // ignore
    }
    if (!keepTelemetryOn) {
      setTelemetryEnabled(false);
      onTelemetryChange?.(false);
      trackEvent('telemetry_toggle', 'banner_off', true);
    } else {
      trackEvent('privacy_banner_dismiss', 'keep_on', true);
    }
    setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Privacy and cookie notice"
      className="fixed right-3 bottom-3 left-3 z-40 mx-auto max-w-2xl rounded-lg border border-[#2d323d] bg-[#111317]/98 p-3.5 text-[12px] shadow-2xl backdrop-blur sm:right-6 sm:bottom-5 sm:left-6 sm:p-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="leading-snug text-[#9aa3b2]">
          No ad cookies. Your Torn API key stays strictly in this browser. Anonymous click counts &amp; trip
          accuracy logs are <strong className="text-[#eceef2]">on by default</strong> (no names, IDs, or keys) —{' '}
          <Link href="/privacy" className="text-[#93c5fd] hover:underline">
            Privacy
          </Link>{' '}
          ·{' '}
          <Link href="/terms" className="text-[#93c5fd] hover:underline">
            Terms
          </Link>
          .
        </p>
        <div className="flex shrink-0 items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => dismiss(false)}
            className="rounded border border-[#282d38] bg-[#16191f] px-3 py-1.5 text-[#9aa3b2] transition hover:border-[#3d4452] hover:text-[#eceef2]"
          >
            Turn off telemetry
          </button>
          <button
            type="button"
            onClick={() => dismiss(true)}
            className="rounded bg-[#eceef2] px-3.5 py-1.5 font-medium text-[#0b0c0e] transition hover:bg-white"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
