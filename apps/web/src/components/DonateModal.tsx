'use client';

import { useEffect } from 'react';
import { ExternalLink, Heart, X } from 'lucide-react';

interface DonateModalProps {
  onClose: () => void;
}

export function DonateModal({ onClose }: DonateModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="donate-modal-title"
        className="w-full max-w-sm rounded-t-xl border border-[#282d38] bg-[#111317] p-5 text-[13px] sm:rounded-lg"
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 id="donate-modal-title" className="flex items-center gap-2 text-[15px] font-semibold text-[#eceef2]">
            <Heart className="h-4 w-4 text-[#fbbf24]" />
            <span>Support torn.travel</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close donate modal"
            className="rounded p-1.5 text-[#677080] hover:text-[#eceef2]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="leading-relaxed text-[#9aa3b2]">
          <strong className="text-[#eceef2]">torn.travel</strong> is free with no paywalls and no ads. If it has saved you wasted flights or made you extra profit, feel free to send a Xanax or any item my way in Torn.
        </p>

        <div className="mt-4 rounded-lg border border-[#20242c] bg-[#16191f] p-3.5 text-center">
          <div className="mb-1 text-[11px] text-[#7c8596]">Send Xanax or any item to</div>
          <a
            href="https://www.torn.com/profiles.php?XID=3815420"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#fbbf24] transition hover:text-[#fde68a] hover:underline"
          >
            <span>Lithium69 [3815420]</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <p className="mt-3 text-center text-[11px] text-[#677080]">
          Optional — never expected. Enjoy the flights!
        </p>
      </div>
    </div>
  );
}
