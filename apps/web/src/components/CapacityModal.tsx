'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface CapacityModalProps {
  currentCapacity: number;
  onClose: () => void;
  onApply: (capacity: number) => void;
}

/**
 * Exact post-Travel 2.0 (Phase 2) capacities verified against Torn Wiki & live API:
 * Base 10 + PI Airstrip / WLT / BCT (+5 -> 15) + Suitcase (+1/+2/+3, largest only)
 * + Faction Excursion (+0..10) + Lingerie 3★ (+2) / Cruise Line (3★ +2, 10★ +5)
 * + Smuggling for Beginners book (+10) / other. Tourism Day doubles total general cap.
 */
export function CapacityModal({ currentCapacity, onClose, onApply }: CapacityModalProps) {
  const [airstrip, setAirstrip] = useState(true);
  const [suitcase, setSuitcase] = useState<number>(3);
  const [faction, setFaction] = useState<number>(10);
  const [companyCap, setCompanyCap] = useState<number>(0);
  const [tourismDay, setTourismDay] = useState(false);
  const [other, setOther] = useState<number>(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const subtotal = 10 + (airstrip ? 5 : 0) + suitcase + faction + companyCap + other;
  const total = tourismDay ? subtotal * 2 : subtotal;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-t-xl border border-[#282d38] bg-[#111317] p-5 sm:rounded-lg">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[15px] font-semibold text-[#eceef2]">Capacity breakdown</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close capacity calculator"
            className="rounded p-1.5 text-[#677080] hover:text-[#eceef2]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5 text-[12px]">
          <div className="flex items-center justify-between py-1 text-[#9aa3b2]">
            <span>Travel 2.0 base</span>
            <span className="font-mono-num text-[#eceef2]">+10</span>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded border border-[#20242c] bg-[#16191f] px-3 py-2.5">
            <span className="flex items-center gap-2 text-[#eceef2]">
              <input
                type="checkbox"
                checked={airstrip}
                onChange={(e) => setAirstrip(e.target.checked)}
                className="h-4 w-4 accent-[#3b82f6]"
              />
              PI Airstrip / WLT / BCT
            </span>
            <span className="font-mono-num text-[#eceef2]">{airstrip ? '+5' : '+0'}</span>
          </label>

          <div>
            <div className="mb-1.5 flex justify-between text-[#9aa3b2]">
              <span>Suitcase (largest only)</span>
              <span className="font-mono-num text-[#eceef2]">+{suitcase}</span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {[
                { label: 'None', val: 0 },
                { label: 'Sm +1', val: 1 },
                { label: 'Md +2', val: 2 },
                { label: 'Lg +3', val: 3 },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setSuitcase(opt.val)}
                  className={`rounded py-2 text-[11px] font-medium transition ${
                    suitcase === opt.val
                      ? 'bg-[#eceef2] text-[#0b0c0e]'
                      : 'border border-[#20242c] bg-[#16191f] text-[#9aa3b2] hover:text-[#eceef2]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex justify-between text-[#9aa3b2]">
              <span>Faction excursion</span>
              <span className="font-mono-num text-[#eceef2]">+{faction}</span>
            </div>
            <input
              type="range"
              aria-label="Faction excursion capacity bonus"
              min={0}
              max={10}
              value={faction}
              onChange={(e) => setFaction(Number(e.target.value))}
              className="tt-slider w-full"
            />
          </div>

          <div>
            <div className="mb-1.5 flex justify-between text-[#9aa3b2]">
              <span>Company (Lingerie / Cruise)</span>
              <span className="font-mono-num text-[#eceef2]">+{companyCap}</span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {[
                { label: 'None', val: 0 },
                { label: '3★ (+2)', val: 2 },
                { label: '10★ Cruise (+5)', val: 5 },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setCompanyCap(opt.val)}
                  className={`rounded py-2 text-[11px] font-medium transition ${
                    companyCap === opt.val
                      ? 'bg-[#eceef2] text-[#0b0c0e]'
                      : 'border border-[#20242c] bg-[#16191f] text-[#9aa3b2] hover:text-[#eceef2]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded border border-[#20242c] bg-[#16191f] px-3 py-2.5 text-[#9aa3b2]">
            <span>Tourism Day (×2 general)</span>
            <input
              type="checkbox"
              checked={tourismDay}
              onChange={(e) => setTourismDay(e.target.checked)}
              className="h-4 w-4 accent-[#3b82f6]"
            />
          </label>

          <label className="flex items-center justify-between rounded border border-[#20242c] bg-[#16191f] px-3 py-2 text-[#9aa3b2]">
            <span>Book / other (+10 Smuggling)</span>
            <input
              type="number"
              min={0}
              max={50}
              value={other}
              onChange={(e) => setOther(Math.max(0, Number(e.target.value) || 0))}
              className="font-mono-num w-14 rounded border border-[#282d38] bg-[#111317] px-2 py-1 text-right text-[#eceef2]"
            />
          </label>
          <p className="text-[11px] text-[#677080]">
            Flower/Toy Shop +5 slots are set separately and aren&apos;t doubled on Tourism Day.
          </p>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-[#20242c] pt-3.5">
          <div className="text-[12px] text-[#677080]">
            Total (was {currentCapacity}){' '}
            <span className="font-mono-num ml-1 text-base font-semibold text-[#eceef2]">{total}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              onApply(total);
              onClose();
            }}
            className="rounded bg-[#eceef2] px-4 py-2 text-[12px] font-medium text-[#0b0c0e] hover:bg-white"
          >
            Use {total}
          </button>
        </div>
      </div>
    </div>
  );
}
