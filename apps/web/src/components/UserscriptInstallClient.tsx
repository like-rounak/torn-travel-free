'use client';

import { useState } from 'react';
import { Check, Copy, Download, ShieldCheck } from 'lucide-react';
import { DEFAULT_PLANNER_SETTINGS, encodeSettingsCode, type PlannerSettings } from '@torn-travel/core';

interface UserscriptInstallClientProps {
  installUrl: string;
  sha256: string;
}

export function UserscriptInstallClient({ installUrl, sha256 }: UserscriptInstallClientProps) {
  const [copiedHash, setCopiedHash] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const copySettingsCode = async () => {
    let settings: PlannerSettings = DEFAULT_PLANNER_SETTINGS;
    try {
      const raw = localStorage.getItem('torntravel.settings.v2');
      if (raw) settings = { ...DEFAULT_PLANNER_SETTINGS, ...(JSON.parse(raw) as Partial<PlannerSettings>), cashOnHand: null };
    } catch {
      // fall back to defaults
    }
    try {
      await navigator.clipboard.writeText(encodeSettingsCode(settings));
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <a
          href={installUrl}
          className="inline-flex items-center gap-2 rounded-lg bg-[#eceef2] px-4 py-2.5 text-[13px] font-semibold text-[#0b0c0e] transition hover:bg-white"
        >
          <Download className="h-4 w-4" />
          <span>Install userscript (.user.js)</span>
        </a>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(installUrl);
              setCopiedUrl(true);
              setTimeout(() => setCopiedUrl(false), 1800);
            } catch {
              // ignore
            }
          }}
          className="inline-flex items-center gap-2 rounded-lg border border-[#282d38] bg-[#16191f] px-4 py-2.5 text-[13px] font-medium text-[#eceef2] transition hover:border-[#4c5463]"
        >
          {copiedUrl ? <Check className="h-4 w-4 text-[#4ade80]" /> : <Copy className="h-4 w-4" />}
          <span>{copiedUrl ? 'URL copied' : 'Copy PDA install URL'}</span>
        </button>
        <button
          type="button"
          onClick={copySettingsCode}
          className="inline-flex items-center gap-2 rounded-lg border border-[#282d38] bg-[#16191f] px-4 py-2.5 text-[13px] font-medium text-[#eceef2] transition hover:border-[#4c5463]"
        >
          {copiedCode ? <Check className="h-4 w-4 text-[#4ade80]" /> : <Copy className="h-4 w-4" />}
          <span>{copiedCode ? 'tt3 code copied' : 'Copy my tt3 settings code'}</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#20242c] bg-[#0b0c0e] px-3.5 py-2.5 text-[12px]">
        <div className="flex min-w-0 items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#4ade80]" />
          <span className="text-[#7c8596]">SHA-256:</span>
          <code className="font-mono-num truncate text-[#c9d0dc]">{sha256}</code>
        </div>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(sha256);
              setCopiedHash(true);
              setTimeout(() => setCopiedHash(false), 1800);
            } catch {
              // ignore
            }
          }}
          className="shrink-0 text-[#93c5fd] hover:underline"
        >
          {copiedHash ? 'Copied' : 'Copy hash'}
        </button>
      </div>
    </div>
  );
}
