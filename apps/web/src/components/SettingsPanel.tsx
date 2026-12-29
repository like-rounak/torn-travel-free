'use client';

import dynamic from 'next/dynamic';
import { memo, useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crosshair,
  Flame,
  Pill,
  ShieldAlert,
  Syringe,
  Upload,
  Users,
  Zap,
} from 'lucide-react';
import {
  COUNTRIES,
  computeMaxRoundTripMinutes,
  getOneWayFlightMinutes,
  type BagMode,
  type CompanySpecial,
  type CountryCode,
  type CurrentTravelState,
  type PlannerSettings,
  type PlayerTimingState,
  type ReturnBeforeKey,
  type TornKeyTier,
  type TravelMethod,
} from '@torn-travel/core';
import {
  formatCashInputValue,
  formatDurationShort,
  formatMoney,
  parseCashInput,
  resolveTimeOnlyWindow,
  toLocalTimeInput,
} from '@/lib/format';
import { decodeSettingsCode, encodeSettingsCode } from '@/lib/settings-codec';
import { trackEvent } from '@/lib/telemetry';
import { CountryFlag } from './CountryFlag';

const CapacityModal = dynamic(
  () => import('./CapacityModal').then((m) => m.CapacityModal),
  { ssr: false },
);

interface SettingsPanelProps {
  settings: PlannerSettings;
  onChange: (patch: Partial<PlannerSettings>) => void;
  bctPrice: number;
  connected: boolean;
  betaMode?: boolean;
  accessLevel?: TornKeyTier;
  apiCashOnHand?: number;
  timing?: PlayerTimingState | null;
  publicFlightNoTimer?: boolean;
  publicFlightLabel?: string;
  publicEtaMinutes?: number;
  onPublicEtaChange?: (mins: number) => void;
  manualTravel: CurrentTravelState;
  onManualTravelChange: (next: CurrentTravelState) => void;
}

// Log-scale cash sliders: 0 -> $0, 1 -> $100K, 99 -> $100M, 100 -> ∞
const MAX_CASH_STEPS = 100;
const MIN_LOG_CASH = Math.log10(100_000);
const MAX_LOG_CASH = Math.log10(100_000_000);

function cashToSlider(value: number | null | undefined): number {
  if (value === null || value === undefined) return MAX_CASH_STEPS;
  if (value <= 0) return 0;
  if (value <= 100_000) return 1;
  if (value >= 100_000_000) return MAX_CASH_STEPS - 1;
  const ratio = (Math.log10(value) - MIN_LOG_CASH) / (MAX_LOG_CASH - MIN_LOG_CASH);
  return Math.max(1, Math.min(MAX_CASH_STEPS - 1, 1 + Math.round(ratio * (MAX_CASH_STEPS - 2))));
}

function sliderToCash(step: number): number | null {
  if (step >= MAX_CASH_STEPS) return null;
  if (step <= 0) return 0;
  const ratio = Math.max(0, step - 1) / (MAX_CASH_STEPS - 2);
  const raw = Math.pow(10, MIN_LOG_CASH + ratio * (MAX_LOG_CASH - MIN_LOG_CASH));
  if (raw < 1_000_000) return Math.round(raw / 50_000) * 50_000;
  if (raw < 10_000_000) return Math.round(raw / 250_000) * 250_000;
  return Math.round(raw / 1_000_000) * 1_000_000;
}

const CASH_PRESETS: Array<[number | null, string]> = [
  [0, '$0'],
  [1_000_000, '$1M'],
  [5_000_000, '$5M'],
  [25_000_000, '$25M'],
  [null, '∞'],
];

function formatHHMMDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}h`;
}

const RETURN_RULES: Array<{
  key: ReturnBeforeKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}> = [
  { key: 'drug', label: 'Drug cooldown', icon: Pill, accent: 'text-[#4ade80]' },
  { key: 'medical', label: 'Medical cooldown', icon: Syringe, accent: 'text-[#93c5fd]' },
  { key: 'booster', label: 'Booster cooldown', icon: Flame, accent: 'text-[#f87171]' },
  { key: 'oc', label: 'OC ready', icon: Users, accent: 'text-[#cbd5e1]' },
  { key: 'rankedWar', label: 'Ranked war start', icon: ShieldAlert, accent: 'text-[#f87171]' },
];

function SegBtn({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded px-2 py-1.5 text-[12px] font-medium transition ${
        active ? 'bg-[#eceef2] text-[#0b0c0e]' : 'text-[#9aa3b2] hover:text-[#eceef2]'
      }`}
    >
      {children}
    </button>
  );
}

export const SettingsPanel = memo(function SettingsPanel({
  settings,
  onChange,
  bctPrice,
  connected,
  betaMode = false,
  accessLevel,
  apiCashOnHand,
  timing,
  publicFlightNoTimer,
  publicFlightLabel,
  publicEtaMinutes = 30,
  onPublicEtaChange,
  manualTravel,
  onManualTravelChange,
}: SettingsPanelProps) {
  const [showCalc, setShowCalc] = useState(false);
  const [showReturnBefore, setShowReturnBefore] = useState(false);
  const [showWasteLimiter, setShowWasteLimiter] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const [importMsg, setImportMsg] = useState<string | null>(null);
  // Draft values keep dragging at 60fps and prevent the plan table above from shifting mid-drag.
  const [draftCashStep, setDraftCashStep] = useState<number | null>(null);
  const [draftFlyCashStep, setDraftFlyCashStep] = useState<number | null>(null);
  const [draftCashText, setDraftCashText] = useState<string | null>(null);
  const [draftFlyCashText, setDraftFlyCashText] = useState<string | null>(null);
  const [cashTextErr, setCashTextErr] = useState(false);
  const [flyCashTextErr, setFlyCashTextErr] = useState(false);
  const [draftMinStock, setDraftMinStock] = useState<string | null>(null);
  const [draftEnergy, setDraftEnergy] = useState<number | null>(null);
  const [draftNerve, setDraftNerve] = useState<number | null>(null);
  const [renderBaseMs] = useState<number>(() => Date.now());
  const now = renderBaseMs;

  const handleExportCode = async () => {
    const code = encodeSettingsCode(settings);
    await navigator.clipboard.writeText(code);
    trackEvent('settings_export');
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleImportCode = () => {
    try {
      const patch = decodeSettingsCode(importText);
      onChange({
        ...patch,
        returnBefore: patch.returnBefore
          ? { ...settings.returnBefore, ...patch.returnBefore }
          : settings.returnBefore,
        enabledCategories: patch.enabledCategories
          ? { ...settings.enabledCategories, ...patch.enabledCategories }
          : settings.enabledCategories,
      });
      trackEvent('settings_import');
      setImportText('');
      setImportMsg('Settings imported.');
      setTimeout(() => {
        setImportMsg(null);
        setShowImport(false);
      }, 1100);
    } catch (err) {
      setImportMsg(err instanceof Error ? err.message : 'Invalid code.');
    }
  };

  const cashSliderVal = draftCashStep ?? cashToSlider(settings.maxCashPerTrip);
  const displayedMaxCash = draftCashStep !== null ? sliderToCash(draftCashStep) : settings.maxCashPerTrip;
  const currentFlyCash = settings.maxCarryFlightCash ?? null;
  const flyCashSliderVal = draftFlyCashStep ?? cashToSlider(currentFlyCash);
  const displayedFlyCash = draftFlyCashStep !== null ? sliderToCash(draftFlyCashStep) : currentFlyCash;
  const energyCap = timing?.energyMax ?? (timing?.isDonator ? 150 : 100);
  const nerveCap = timing?.nerveMax ?? 55;
  const displayedEnergy =
    draftEnergy !== null
      ? draftEnergy > energyCap
        ? null
        : draftEnergy
      : settings.wasteEnergyLimit;
  const displayedNerve =
    draftNerve !== null
      ? draftNerve > nerveCap
        ? null
        : draftNerve
      : settings.wasteNerveLimit;
  const maxRtMin = computeMaxRoundTripMinutes(settings, timing);
  const transferMin = Math.max(0, Math.floor(settings.transferMinutes || 0));
  const enabledReturnCount = Object.values(settings.returnBefore ?? {}).filter((r) => r.enabled).length;
  const hasTimingSync = accessLevel === 'minimal' || accessLevel === 'limited' || accessLevel === 'full';

  const commitCash = (rawStep: number) => {
    setDraftCashStep(null);
    const nextCash = sliderToCash(rawStep);
    if (nextCash !== settings.maxCashPerTrip) {
      onChange({ maxCashPerTrip: nextCash });
    }
  };

  const commitFlyCash = (rawStep: number) => {
    setDraftFlyCashStep(null);
    const nextFlyCash = sliderToCash(rawStep);
    if (nextFlyCash !== currentFlyCash) {
      onChange({ maxCarryFlightCash: nextFlyCash });
    }
  };

  const commitEnergy = (raw: number) => {
    setDraftEnergy(null);
    const nextVal = raw > energyCap ? null : raw;
    if (nextVal !== settings.wasteEnergyLimit) {
      onChange({ wasteEnergyLimit: nextVal });
    }
  };

  const commitNerve = (raw: number) => {
    setDraftNerve(null);
    const nextVal = raw > nerveCap ? null : raw;
    if (nextVal !== settings.wasteNerveLimit) {
      onChange({ wasteNerveLimit: nextVal });
    }
  };

  const commitCashText = (raw: string) => {
    const parsed = parseCashInput(raw);
    if (!parsed.ok) {
      setCashTextErr(true);
      return;
    }
    setCashTextErr(false);
    setDraftCashText(null);
    setDraftCashStep(null);
    if (parsed.value !== settings.maxCashPerTrip) {
      onChange({ maxCashPerTrip: parsed.value });
    }
  };

  const commitFlyCashText = (raw: string) => {
    const parsed = parseCashInput(raw);
    if (!parsed.ok) {
      setFlyCashTextErr(true);
      return;
    }
    setFlyCashTextErr(false);
    setDraftFlyCashText(null);
    setDraftFlyCashStep(null);
    if (parsed.value !== currentFlyCash) {
      onChange({ maxCarryFlightCash: parsed.value });
    }
  };

  const allowedCountries = useMemo(
    () =>
      COUNTRIES.filter((c) => {
        const rt = getOneWayFlightMinutes(c.code, settings.travelMethod, settings.mailingBook) * 2 + transferMin;
        return maxRtMin === null || rt <= maxRtMin;
      }),
    [settings.travelMethod, settings.mailingBook, transferMin, maxRtMin],
  );

  const updateReturnRule = (key: ReturnBeforeKey, patch: Partial<{ enabled: boolean; leewayMinutes: number }>) => {
    onChange({
      returnBefore: {
        ...settings.returnBefore,
        [key]: {
          ...settings.returnBefore[key],
          ...patch,
        },
      },
    });
  };

  return (
    <section className="rounded-lg border border-[#20242c] bg-[#111317] p-4 text-[13px]">
      <button
        type="button"
        onClick={() => setMobileOpen((v) => !v)}
        aria-expanded={mobileOpen}
        className="flex w-full items-center justify-between text-left lg:pointer-events-none lg:mb-4"
      >
        <div className="flex items-center gap-2">
          <h2 className="text-[15px] font-semibold text-[#eceef2]">Settings</h2>
          <span className="font-mono-num text-[11px] text-[#7c8596] lg:hidden">
            {settings.capacity} cap · {settings.travelMethod}
          </span>
        </div>
        <span className="text-[#7c8596] lg:hidden">
          {mobileOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>

      <div className={`${mobileOpen ? 'mt-4 block' : 'hidden'} space-y-4 lg:mt-0 lg:block`}>
        {/* Load & Capacity */}
        <div className="space-y-3">
          <div className="flex items-end gap-2">
            <label className="flex-1">
              <span className="mb-1 block text-[12px] text-[#7c8596]">Capacity</span>
              <input
                type="number"
                min={1}
                max={100}
                value={settings.capacity}
                onChange={(e) =>
                  onChange({ capacity: Math.max(1, Math.min(100, Math.floor(Number(e.target.value) || 1))) })
                }
                className="font-mono-num w-full rounded border border-[#20242c] bg-[#16191f] px-2.5 py-1.5 text-[13px] text-[#eceef2] focus:border-[#3d4452] focus:outline-none"
              />
            </label>
            <button
              onClick={() => setShowCalc(true)}
              title="Capacity breakdown (Traveling 2.0)"
              className="rounded border border-[#20242c] bg-[#16191f] p-2 text-[#9aa3b2] hover:border-[#3d4452] hover:text-[#eceef2]"
            >
              <Calculator className="h-4 w-4" />
            </button>
            <div className="flex-1">
              <span className="mb-1 block text-[12px] text-[#7c8596]" title="Mixed applies to your active flight only; future trips are single-item.">
                Bag mode
              </span>
              <div className="grid grid-cols-2 rounded border border-[#20242c] bg-[#16191f] p-0.5">
                {(['mixed', 'single'] as BagMode[]).map((m) => (
                  <SegBtn key={m} active={settings.bagMode === m} onClick={() => onChange({ bagMode: m })}>
                    {m === 'mixed' ? 'Mixed*' : 'Single'}
                  </SegBtn>
                ))}
              </div>
            </div>
          </div>
          {settings.bagMode === 'mixed' && (
            <p className="-mt-1.5 text-[11px] text-[#677080]">
              * Mixed applies to your current active trip only; future predicted trips stay single-item.
            </p>
          )}

          <div>
            <span className="mb-1 block text-[12px] text-[#7c8596]">Company special (7★+)</span>
            <div className="grid grid-cols-3 rounded border border-[#20242c] bg-[#16191f] p-0.5">
              {(
                [
                  ['none', 'None'],
                  ['flowers', '+5 flowers'],
                  ['plushies', '+5 plushies'],
                ] as Array<[CompanySpecial, string]>
              ).map(([v, label]) => (
                <SegBtn key={v} active={settings.companySpecial === v} onClick={() => onChange({ companySpecial: v })}>
                  {label}
                </SegBtn>
              ))}
            </div>
          </div>

          <div>
            <span className="mb-1 block text-[12px] text-[#7c8596]">Travel method</span>
            <div className="grid grid-cols-4 rounded border border-[#20242c] bg-[#16191f] p-0.5">
              {(
                [
                  ['standard', 'Std'],
                  ['airstrip', 'Airstrip'],
                  ['private', 'WLT'],
                  ['business', 'BCT'],
                ] as Array<[TravelMethod, string]>
              ).map(([v, label]) => (
                <SegBtn key={v} active={settings.travelMethod === v} onClick={() => onChange({ travelMethod: v })}>
                  {label}
                </SegBtn>
              ))}
            </div>
          </div>
        </div>

        {/* Auto-detected Carrying Cash (read-only!) + Max Cash Per Trip Slider */}
        <div className="space-y-3 border-t border-[#1c2027] pt-4">
          <div className="flex items-center justify-between rounded border border-[#20242c] bg-[#16191f] px-3 py-2">
            <span className="text-[12px] text-[#7c8596]">Carrying cash</span>
            {apiCashOnHand !== undefined ? (
              <span className="font-mono-num flex items-center gap-1.5 text-[13px] font-medium text-[#eceef2]">
                {formatMoney(apiCashOnHand)}
                <span className="rounded bg-[#4ade80]/15 px-1.5 py-0.5 text-[10px] font-normal text-[#4ade80]">
                  auto
                </span>
              </span>
            ) : (
              <span className="text-[12px] text-[#677080]">Auto (Limited access)</span>
            )}
          </div>

          {betaMode && (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2 text-[12px]">
                <label
                  htmlFor="torn-buy-budget-input"
                  className="text-[#7c8596]"
                  title="Cash spent at home in Torn per trip on outbound items and BCT (e.g. 10k, 1.5m, 100000, ∞)."
                >
                  Torn buy budget
                </label>
                <div className="flex items-center gap-1.5">
                  {draftCashStep !== null && (
                    <span className="text-[10px] text-[#7c8596]">release to apply</span>
                  )}
                  <input
                    id="torn-buy-budget-input"
                    type="text"
                    inputMode="decimal"
                    aria-label="Torn buy budget"
                    placeholder="∞"
                    value={draftCashText ?? formatCashInputValue(displayedMaxCash)}
                    onChange={(e) => {
                      setDraftCashText(e.target.value);
                      if (cashTextErr) setCashTextErr(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.currentTarget.blur();
                      } else if (e.key === 'Escape') {
                        setDraftCashText(null);
                        setCashTextErr(false);
                      }
                    }}
                    onBlur={(e) => commitCashText(e.currentTarget.value)}
                    className={`font-mono-num w-24 rounded border bg-[#16191f] px-2 py-0.5 text-right text-[12px] text-[#eceef2] placeholder:text-[#677080] focus:outline-none ${
                      cashTextErr ? 'border-[#f87171]' : 'border-[#20242c] focus:border-[#3d4452]'
                    }`}
                  />
                </div>
              </div>
              <input
                type="range"
                aria-label="Torn buy budget slider"
                min={0}
                max={MAX_CASH_STEPS}
                step={1}
                value={cashSliderVal}
                onChange={(e) => {
                  setDraftCashText(null);
                  setCashTextErr(false);
                  setDraftCashStep(Number(e.target.value));
                }}
                onPointerUp={(e) => {
                  if (draftCashStep !== null) commitCash(Number(e.currentTarget.value));
                }}
                onPointerCancel={(e) => {
                  if (draftCashStep !== null) commitCash(Number(e.currentTarget.value));
                }}
                onTouchEnd={(e) => {
                  if (draftCashStep !== null) commitCash(Number(e.currentTarget.value));
                }}
                onMouseUp={(e) => {
                  if (draftCashStep !== null) commitCash(Number(e.currentTarget.value));
                }}
                onKeyUp={(e) => {
                  if (draftCashStep !== null) commitCash(Number(e.currentTarget.value));
                }}
                onBlur={(e) => {
                  if (draftCashStep !== null) commitCash(Number(e.currentTarget.value));
                }}
                className="tt-slider w-full"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {CASH_PRESETS.map(([val, label]) => {
                  const active = displayedMaxCash === val;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        setDraftCashStep(null);
                        setDraftCashText(null);
                        setCashTextErr(false);
                        if (settings.maxCashPerTrip !== val) onChange({ maxCashPerTrip: val });
                      }}
                      className={`font-mono-num flex-1 rounded border px-1.5 py-1 text-[11px] transition ${
                        active
                          ? 'border-[#eceef2] bg-[#eceef2] font-semibold text-[#0b0c0e]'
                          : 'border-[#20242c] bg-[#16191f] text-[#9aa3b2] hover:border-[#3d4452] hover:text-[#eceef2]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-[11px] text-[#677080]">
                Spent in Torn on outbound buys (type 10k, 1.5m, 100000, or blank for ∞).
              </p>

              <div className="mt-3 space-y-2 rounded border border-[#20242c] bg-[#14171d] p-2.5">
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={settings.outboundCityOnly ?? true}
                    onChange={(e) => onChange({ outboundCityOnly: e.target.checked })}
                    className="mt-0.5 h-3.5 w-3.5 accent-[#3b82f6]"
                  />
                  <span>
                    <span className="block text-[12px] font-medium text-[#eceef2]">
                      Buy in Torn City shops only
                    </span>
                    <span className="block text-[11px] text-[#677080]">
                      Uses your API key (Public) to check live City Shop stock. Turn off to include Item Market / Bazaar.
                    </span>
                  </span>
                </label>
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={settings.outboundIncludeWeapons ?? false}
                    onChange={(e) => onChange({ outboundIncludeWeapons: e.target.checked })}
                    className="mt-0.5 h-3.5 w-3.5 accent-[#3b82f6]"
                  />
                  <span>
                    <span className="block text-[12px] font-medium text-[#eceef2]">
                      Include weapons &amp; armor
                    </span>
                    <span className="block text-[11px] text-[#677080]">
                      Includes Arms Dealer weapons and armor when selling abroad.
                    </span>
                  </span>
                </label>
              </div>
            </div>
          )}

          <div className={betaMode ? 'pt-1' : ''}>
            <div className="mb-1.5 flex items-center justify-between gap-2 text-[12px]">
              <label
                htmlFor="fly-with-cash-input"
                className="text-[#7c8596]"
                title="Caps wallet cash carried abroad (mug protection). In BETA mode, outbound sales still fund return buys."
              >
                Fly with cash
              </label>
              <div className="flex items-center gap-1.5">
                {draftFlyCashStep !== null && (
                  <span className="text-[10px] text-[#7c8596]">release to apply</span>
                )}
                <input
                  id="fly-with-cash-input"
                  type="text"
                  inputMode="decimal"
                  aria-label="Fly with cash"
                  placeholder="∞"
                  value={draftFlyCashText ?? formatCashInputValue(displayedFlyCash)}
                  onChange={(e) => {
                    setDraftFlyCashText(e.target.value);
                    if (flyCashTextErr) setFlyCashTextErr(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                    } else if (e.key === 'Escape') {
                      setDraftFlyCashText(null);
                      setFlyCashTextErr(false);
                    }
                  }}
                  onBlur={(e) => commitFlyCashText(e.currentTarget.value)}
                  className={`font-mono-num w-24 rounded border bg-[#16191f] px-2 py-0.5 text-right text-[12px] placeholder:text-[#677080] focus:outline-none ${
                    flyCashTextErr
                      ? 'border-[#f87171] text-[#eceef2]'
                      : displayedFlyCash === 0 && draftFlyCashText === null
                        ? 'border-[#20242c] text-[#4ade80] focus:border-[#3d4452]'
                        : 'border-[#20242c] text-[#eceef2] focus:border-[#3d4452]'
                  }`}
                />
              </div>
            </div>
            <input
              type="range"
              aria-label="Maximum cash to fly with"
              min={0}
              max={MAX_CASH_STEPS}
              step={1}
              value={flyCashSliderVal}
              onChange={(e) => {
                setDraftFlyCashText(null);
                setFlyCashTextErr(false);
                setDraftFlyCashStep(Number(e.target.value));
              }}
              onPointerUp={(e) => {
                if (draftFlyCashStep !== null) commitFlyCash(Number(e.currentTarget.value));
              }}
              onPointerCancel={(e) => {
                if (draftFlyCashStep !== null) commitFlyCash(Number(e.currentTarget.value));
              }}
              onTouchEnd={(e) => {
                if (draftFlyCashStep !== null) commitFlyCash(Number(e.currentTarget.value));
              }}
              onMouseUp={(e) => {
                if (draftFlyCashStep !== null) commitFlyCash(Number(e.currentTarget.value));
              }}
              onKeyUp={(e) => {
                if (draftFlyCashStep !== null) commitFlyCash(Number(e.currentTarget.value));
              }}
              onBlur={(e) => {
                if (draftFlyCashStep !== null) commitFlyCash(Number(e.currentTarget.value));
              }}
              className="tt-slider w-full"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {CASH_PRESETS.map(([val, label]) => {
                const active = displayedFlyCash === val;
                return (
                  <button
                    key={`fly-${label}`}
                    type="button"
                    onClick={() => {
                      setDraftFlyCashStep(null);
                      setDraftFlyCashText(null);
                      setFlyCashTextErr(false);
                      if (currentFlyCash !== val) onChange({ maxCarryFlightCash: val });
                    }}
                    className={`font-mono-num flex-1 rounded border px-1.5 py-1 text-[11px] transition ${
                      active
                        ? 'border-[#eceef2] bg-[#eceef2] font-semibold text-[#0b0c0e]'
                        : 'border-[#20242c] bg-[#16191f] text-[#9aa3b2] hover:border-[#3d4452] hover:text-[#eceef2]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-[11px] text-[#677080]">
              {betaMode
                ? 'Caps wallet cash carried abroad ($0 keeps flying mug-safe).'
                : 'Caps cash carried abroad (type 10k, 1.5m, 100000, or blank for ∞).'}
            </p>
          </div>
        </div>

        {/* Public key active flight ETA */}
        {connected && publicFlightNoTimer && (
          <div className="space-y-1.5 border-t border-[#1c2027] pt-3.5">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="truncate text-[#93c5fd]">{publicFlightLabel}</span>
              <label className="flex shrink-0 items-center gap-1 text-[#7c8596]">
                <span>ETA</span>
                <input
                  type="number"
                  min={1}
                  max={400}
                  value={publicEtaMinutes}
                  onChange={(e) =>
                    onPublicEtaChange?.(Math.max(1, Math.min(400, Number(e.target.value) || 1)))
                  }
                  className="font-mono-num w-14 rounded border border-[#20242c] bg-[#16191f] px-2 py-0.5 text-right text-[#eceef2]"
                />
                <span>m</span>
              </label>
            </div>
            <p className="text-[11px] text-[#677080]">
              Public keys hide flight timers — use a Minimal key to sync exact arrival time.
            </p>
          </div>
        )}

        {/* Current Flight Override (when not connected via API) */}
        {!connected && (
          <div className="space-y-2 border-t border-[#1c2027] pt-4">
            <span className="block text-[12px] text-[#7c8596]">Current position (or connect API key)</span>
            <div className="grid grid-cols-4 rounded border border-[#20242c] bg-[#16191f] p-0.5">
              {(
                [
                  ['in_torn', 'Torn'],
                  ['flying_to', 'Flying'],
                  ['in_abroad', 'Abroad'],
                  ['returning', 'Return'],
                ] as Array<[CurrentTravelState['status'], string]>
              ).map(([st, label]) => (
                <SegBtn
                  key={st}
                  active={manualTravel.status === st}
                  onClick={() =>
                    onManualTravelChange({
                      status: st,
                      countryCode: st === 'in_torn' ? null : (manualTravel.countryCode ?? 'sou'),
                      countryName:
                        st === 'in_torn'
                          ? null
                          : COUNTRIES.find((c) => c.code === (manualTravel.countryCode ?? 'sou'))?.name ?? null,
                      timeLeftMinutes: st === 'flying_to' || st === 'returning' ? manualTravel.timeLeftMinutes || 15 : 0,
                      arrivesAtIso: null,
                    })
                  }
                >
                  {label}
                </SegBtn>
              ))}
            </div>
            {manualTravel.status !== 'in_torn' && (
              <div className="flex gap-2">
                <select
                  value={manualTravel.countryCode ?? 'sou'}
                  onChange={(e) => {
                    const code = e.target.value as CountryCode;
                    onManualTravelChange({
                      ...manualTravel,
                      countryCode: code,
                      countryName: COUNTRIES.find((c) => c.code === code)?.name ?? code,
                    });
                  }}
                  className="flex-1 rounded border border-[#20242c] bg-[#16191f] px-2 py-1.5 text-[13px] text-[#eceef2]"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {(manualTravel.status === 'flying_to' || manualTravel.status === 'returning') && (
                  <label className="flex items-center gap-1 text-[12px] text-[#7c8596]">
                    <input
                      type="number"
                      min={1}
                      max={400}
                      value={manualTravel.timeLeftMinutes}
                      onChange={(e) =>
                        onManualTravelChange({
                          ...manualTravel,
                          timeLeftMinutes: Math.max(1, Math.min(400, Number(e.target.value) || 1)),
                        })
                      }
                      className="font-mono-num w-14 rounded border border-[#20242c] bg-[#16191f] px-2 py-1 text-right text-[#eceef2]"
                    />
                    <span>m</span>
                  </label>
                )}
              </div>
            )}
          </div>
        )}

        {/* Planning Window */}
        <div className="space-y-3 border-t border-[#1c2027] pt-4">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="mb-1 block text-[12px] text-[#7c8596]">Departure</span>
              <div className="grid grid-cols-2 rounded border border-[#20242c] bg-[#16191f] p-0.5">
                <SegBtn
                  active={settings.departureMode === 'now'}
                  onClick={() => onChange({ departureMode: 'now', startTimeIso: null, endTimeIso: null })}
                >
                  Now
                </SegBtn>
                <SegBtn
                  active={settings.departureMode === 'custom'}
                  onClick={() =>
                    onChange({
                      departureMode: 'custom',
                      startTimeIso: settings.startTimeIso ?? new Date(now).toISOString(),
                      endTimeIso: settings.endTimeIso ?? new Date(now + settings.autoShiftHours * 3600_000).toISOString(),
                    })
                  }
                >
                  Custom
                </SegBtn>
              </div>
            </div>
            <div>
              <span className="mb-1 block text-[12px] text-[#7c8596]">End in</span>
              <div className="grid grid-cols-2 rounded border border-[#20242c] bg-[#16191f] p-0.5">
                <SegBtn active={settings.preferredEndLocation === 'torn'} onClick={() => onChange({ preferredEndLocation: 'torn' })}>
                  Torn
                </SegBtn>
                <SegBtn active={settings.preferredEndLocation === 'abroad'} onClick={() => onChange({ preferredEndLocation: 'abroad' })}>
                  Abroad
                </SegBtn>
              </div>
            </div>
          </div>

          {settings.departureMode === 'custom' ? (() => {
            const startVal = toLocalTimeInput(settings.startTimeIso, now);
            const endVal = toLocalTimeInput(settings.endTimeIso, now + settings.autoShiftHours * 3600_000);
            const isOvernight = Boolean(startVal && endVal && endVal <= startVal);
            return (
              <div className="grid grid-cols-2 gap-2">
                <label>
                  <span className="mb-1 block text-[12px] text-[#7c8596]">Start</span>
                  <input
                    type="time"
                    aria-label="Custom start time"
                    value={startVal}
                    onChange={(e) => {
                      const next = resolveTimeOnlyWindow(e.target.value, endVal, now);
                      if (next) onChange({ startTimeIso: next.startTimeIso, endTimeIso: next.endTimeIso });
                    }}
                    className="font-mono-num w-full rounded border border-[#20242c] bg-[#16191f] px-2.5 py-1.5 text-[13px] text-[#eceef2] focus:border-[#3d4452] focus:outline-none"
                  />
                </label>
                <label>
                  <span className="mb-1 flex items-center justify-between text-[12px] text-[#7c8596]">
                    <span>End</span>
                    {isOvernight && <span className="font-mono-num text-[10px] text-[#677080]">+1d</span>}
                  </span>
                  <input
                    type="time"
                    aria-label="Custom end time"
                    value={endVal}
                    onChange={(e) => {
                      const next = resolveTimeOnlyWindow(startVal, e.target.value, now);
                      if (next) onChange({ startTimeIso: next.startTimeIso, endTimeIso: next.endTimeIso });
                    }}
                    className="font-mono-num w-full rounded border border-[#20242c] bg-[#16191f] px-2.5 py-1.5 text-[13px] text-[#eceef2] focus:border-[#3d4452] focus:outline-none"
                  />
                </label>
              </div>
            );
          })() : (
            <div className="grid grid-cols-2 gap-2">
              <label>
                <span className="mb-1 block text-[12px] text-[#7c8596]">Horizon (hrs)</span>
                <input
                  type="number"
                  min={1}
                  max={72}
                  value={settings.autoShiftHours}
                  onChange={(e) => onChange({ autoShiftHours: Math.max(1, Math.min(72, Number(e.target.value) || 12)) })}
                  className="font-mono-num w-full rounded border border-[#20242c] bg-[#16191f] px-2.5 py-1.5 text-[#eceef2]"
                />
              </label>
              <label>
                <span className="mb-1 block text-[12px] text-[#7c8596]">Transfer (min)</span>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={settings.transferMinutes}
                  onChange={(e) => onChange({ transferMinutes: Math.max(0, Math.min(60, Math.floor(Number(e.target.value) || 0))) })}
                  className="font-mono-num w-full rounded border border-[#20242c] bg-[#16191f] px-2.5 py-1.5 text-[#eceef2]"
                />
              </label>
            </div>
          )}
        </div>

        {/* Mechanics Toggles */}
        <div className="space-y-2.5 border-t border-[#1c2027] pt-4 text-[13px]">
          <label className="flex cursor-pointer items-center justify-between gap-2 text-[#9aa3b2] hover:text-[#eceef2]">
            <span>&ldquo;Mailing yourself abroad&rdquo; (−25%)</span>
            <input
              type="checkbox"
              checked={settings.mailingBook}
              onChange={(e) => onChange({ mailingBook: e.target.checked })}
              className="h-4 w-4 accent-[#3b82f6]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-2 text-[#9aa3b2] hover:text-[#eceef2]">
            <span>Item market tax (−5% · bazaar 0%)</span>
            <input
              type="checkbox"
              checked={settings.applyMarketTax}
              onChange={(e) => onChange({ applyMarketTax: e.target.checked })}
              className="h-4 w-4 accent-[#3b82f6]"
            />
          </label>
          {settings.travelMethod === 'business' && (
            <label className="flex cursor-pointer items-center justify-between gap-2 text-[#9aa3b2] hover:text-[#eceef2]">
              <span>Deduct BCT ({formatMoney(bctPrice)}/RT)</span>
              <input
                type="checkbox"
                checked={settings.deductBctCost}
                onChange={(e) => onChange({ deductBctCost: e.target.checked })}
                className="h-4 w-4 accent-[#3b82f6]"
              />
            </label>
          )}
          <label className="flex cursor-pointer items-center justify-between gap-2 text-[#9aa3b2] hover:text-[#eceef2]">
            <span>Respect abroad stock</span>
            <input
              type="checkbox"
              checked={settings.respectAbroadStock}
              onChange={(e) => onChange({ respectAbroadStock: e.target.checked })}
              className="h-4 w-4 accent-[#3b82f6]"
            />
          </label>
          {settings.respectAbroadStock && (
            <div className="flex items-center justify-between gap-2 pl-3 text-[12px]">
              <label
                htmlFor="min-stock-on-landing"
                className="text-[#7c8596]"
                title="Only suggest predicted trips with at least this many items left when you land (default 1000). Set 0 for no minimum."
              >
                Min. stock on landing
              </label>
              <input
                id="min-stock-on-landing"
                type="number"
                min={0}
                max={50000}
                step={50}
                value={draftMinStock ?? String(settings.minStockOnLanding ?? 1000)}
                onChange={(e) => setDraftMinStock(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  else if (e.key === 'Escape') setDraftMinStock(null);
                }}
                onBlur={(e) => {
                  const raw = e.currentTarget.value.trim();
                  setDraftMinStock(null);
                  const parsed = raw === '' ? 0 : Math.floor(Number(raw));
                  const nextVal = Number.isFinite(parsed) ? Math.max(0, Math.min(50_000, parsed)) : 1000;
                  if (nextVal !== (settings.minStockOnLanding ?? 1000)) {
                    onChange({ minStockOnLanding: nextVal });
                  }
                }}
                className="font-mono-num w-24 rounded border border-[#20242c] bg-[#16191f] px-2 py-1 text-right text-[12px] text-[#eceef2] focus:border-[#3d4452] focus:outline-none"
              />
            </div>
          )}
          <label
            className={`flex items-start justify-between gap-2 pl-3 text-[12px] ${
              settings.respectAbroadStock
                ? 'cursor-pointer text-[#9aa3b2] hover:text-[#eceef2]'
                : 'cursor-not-allowed text-[#555d6e]'
            }`}
          >
            <div>
              <div>Include pauses for next trip</div>
              <div className="text-[11px] text-[#677080]">
                {settings.respectAbroadStock
                  ? 'Waits in Torn when a restock increases profit.'
                  : 'Requires Respect abroad stock.'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.allowPausesForRestock}
              disabled={!settings.respectAbroadStock}
              onChange={(e) => onChange({ allowPausesForRestock: e.target.checked })}
              className="mt-0.5 h-4 w-4 accent-[#3b82f6] disabled:opacity-40"
            />
          </label>
          <label className="flex cursor-pointer items-start justify-between gap-2 text-[#9aa3b2] hover:text-[#eceef2]">
            <div>
              <div>Rehab trip</div>
              <div className="text-[11px] text-[#677080]">Forces Switzerland first if it fits.</div>
            </div>
            <input
              type="checkbox"
              checked={settings.rehabTrip}
              onChange={(e) => onChange({ rehabTrip: e.target.checked })}
              className="mt-0.5 h-4 w-4 accent-[#3b82f6]"
            />
          </label>
        </div>

        {/* Return to Torn before */}
        <div className="border-t border-[#1c2027] pt-3.5">
          <button
            type="button"
            onClick={() => setShowReturnBefore((v) => !v)}
            className="flex w-full items-center justify-between gap-2 text-left"
          >
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-medium text-[#eceef2]">Return to Torn before</span>
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                  enabledReturnCount > 0
                    ? 'bg-[#3b82f6]/15 text-[#93c5fd]'
                    : 'bg-[#1f232b] text-[#7c8596]'
                }`}
              >
                {enabledReturnCount > 0 ? `${enabledReturnCount} active` : 'Disabled'}
              </span>
            </div>
            {showReturnBefore ? (
              <ChevronUp className="h-4 w-4 text-[#7c8596]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#7c8596]" />
            )}
          </button>

          {showReturnBefore && (
            <div className="mt-3 space-y-2">
              <div className="flex justify-end text-[11px] text-[#7c8596]">Leeway (min.)</div>
              {RETURN_RULES.map(({ key, label, icon: Icon, accent }) => {
                const rule = settings.returnBefore?.[key] ?? { enabled: false, leewayMinutes: 0 };
                return (
                  <div key={key} className="flex items-center justify-between gap-2">
                    <label className="flex cursor-pointer items-center gap-2 text-[#eceef2]">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) => updateReturnRule(key, { enabled: e.target.checked })}
                        className="h-4 w-4 accent-[#3b82f6]"
                      />
                      <Icon className={`h-3.5 w-3.5 ${accent}`} />
                      <span className="text-[13px]">{label}</span>
                    </label>
                    <input
                      type="number"
                      min={-180}
                      max={180}
                      value={rule.leewayMinutes}
                      onChange={(e) =>
                        updateReturnRule(key, {
                          leewayMinutes: Math.max(-180, Math.min(180, Math.round(Number(e.target.value) || 0))),
                        })
                      }
                      className="font-mono-num w-14 rounded border border-[#20242c] bg-[#16191f] px-2 py-1 text-right text-[12px] text-[#eceef2] focus:border-[#3d4452] focus:outline-none"
                    />
                  </div>
                );
              })}
              <p className="pt-1 text-[11px] text-[#677080]">
                Negative leeway returns early; positive tolerates being late.{' '}
                {!hasTimingSync && 'Connect Minimal+ key to sync live timers.'}
              </p>
            </div>
          )}
        </div>

        {/* Limit natural energy/nerve waste */}
        <div className="border-t border-[#1c2027] pt-3.5">
          <button
            type="button"
            onClick={() => setShowWasteLimiter((v) => !v)}
            className="flex w-full items-center justify-between gap-2 text-left"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-medium text-[#eceef2]">Limit E/N waste</span>
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-medium font-mono-num ${
                  maxRtMin !== null
                    ? 'bg-[#4ade80]/15 text-[#4ade80]'
                    : 'bg-[#1f232b] text-[#7c8596]'
                }`}
              >
                {maxRtMin !== null ? `Max: ${formatHHMMDuration(maxRtMin)}` : 'Disabled'}
              </span>
            </div>
            {showWasteLimiter ? (
              <ChevronUp className="h-4 w-4 text-[#7c8596]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#7c8596]" />
            )}
          </button>

          {showWasteLimiter && (
            <div className="mt-3 space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[12px] text-[#9aa3b2]">
                  <Crosshair className="h-3.5 w-3.5 text-[#4ade80]" />
                  <span>Trips allowed ({allowedCountries.length}/{COUNTRIES.length}):</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {allowedCountries.length === 0 ? (
                    <span className="text-[11px] text-[#f87171]">None fit in {maxRtMin}m</span>
                  ) : (
                    allowedCountries.map((c) => (
                      <span
                        key={c.code}
                        title={`${c.name} (${formatDurationShort(getOneWayFlightMinutes(c.code, settings.travelMethod, settings.mailingBook) * 2 + transferMin)} RT)`}
                      >
                        <CountryFlag code={c.code} size="sm" />
                      </span>
                    ))
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="mb-1.5 flex items-center gap-1 text-[12px] text-[#9aa3b2]">
                    <Zap className="h-3.5 w-3.5 text-[#4ade80]" />
                    <span className="font-mono-num">
                      {displayedEnergy === null ? 'Any E' : `Waste ${displayedEnergy} E`}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Maximum wasted energy"
                    min={0}
                    max={energyCap + 1}
                    step={1}
                    value={draftEnergy ?? (settings.wasteEnergyLimit === null ? energyCap + 1 : Math.min(energyCap, settings.wasteEnergyLimit))}
                    onChange={(e) => setDraftEnergy(Number(e.target.value))}
                    onPointerUp={(e) => commitEnergy(Number(e.currentTarget.value))}
                    onPointerCancel={(e) => commitEnergy(Number(e.currentTarget.value))}
                    onTouchEnd={(e) => commitEnergy(Number(e.currentTarget.value))}
                    onMouseUp={(e) => commitEnergy(Number(e.currentTarget.value))}
                    onKeyUp={(e) => commitEnergy(Number(e.currentTarget.value))}
                    onBlur={(e) => {
                      if (draftEnergy !== null) commitEnergy(Number(e.currentTarget.value));
                    }}
                    className="tt-slider w-full"
                  />
                </div>
                <div>
                  <div className="mb-1.5 flex items-center gap-1 text-[12px] text-[#9aa3b2]">
                    <Flame className="h-3.5 w-3.5 text-[#fb923c]" />
                    <span className="font-mono-num">
                      {displayedNerve === null ? 'Any N' : `Waste ${displayedNerve} N`}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Maximum wasted nerve"
                    min={0}
                    max={nerveCap + 1}
                    step={1}
                    value={draftNerve ?? (settings.wasteNerveLimit === null ? nerveCap + 1 : Math.min(nerveCap, settings.wasteNerveLimit))}
                    onChange={(e) => setDraftNerve(Number(e.target.value))}
                    onPointerUp={(e) => commitNerve(Number(e.currentTarget.value))}
                    onPointerCancel={(e) => commitNerve(Number(e.currentTarget.value))}
                    onTouchEnd={(e) => commitNerve(Number(e.currentTarget.value))}
                    onMouseUp={(e) => commitNerve(Number(e.currentTarget.value))}
                    onKeyUp={(e) => commitNerve(Number(e.currentTarget.value))}
                    onBlur={(e) => {
                      if (draftNerve !== null) commitNerve(Number(e.currentTarget.value));
                    }}
                    className="tt-slider w-full"
                  />
                </div>
              </div>
              <p className="text-[11px] text-[#677080]">
                Avoids losing natural regen during flights (assumes departing drained; cap {energyCap}E / {nerveCap}N).
              </p>
            </div>
          )}
        </div>

        {/* Clock */}
        <div className="grid grid-cols-2 gap-2 border-t border-[#1c2027] pt-3.5">
          <div className="grid grid-cols-2 rounded border border-[#20242c] bg-[#16191f] p-0.5">
            <SegBtn active={settings.timeDisplay === 'local'} onClick={() => onChange({ timeDisplay: 'local' })}>
              Local
            </SegBtn>
            <SegBtn active={settings.timeDisplay === 'tct'} onClick={() => onChange({ timeDisplay: 'tct' })}>
              TCT
            </SegBtn>
          </div>
          <div className="grid grid-cols-2 rounded border border-[#20242c] bg-[#16191f] p-0.5">
            <SegBtn active={settings.clockFormat === '12h'} onClick={() => onChange({ clockFormat: '12h' })}>
              12h
            </SegBtn>
            <SegBtn active={settings.clockFormat === '24h'} onClick={() => onChange({ clockFormat: '24h' })}>
              24h
            </SegBtn>
          </div>
        </div>

        {/* Cross-device settings transfer (API key excluded) */}
        <div className="space-y-2 border-t border-[#1c2027] pt-3.5">
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="text-[#7c8596]">Move settings</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportCode}
                className="inline-flex items-center gap-1 rounded border border-[#20242c] bg-[#16191f] px-2 py-1 text-[11px] text-[#9aa3b2] hover:border-[#3d4452] hover:text-[#eceef2]"
              >
                {copiedCode ? <Check className="h-3 w-3 text-[#4ade80]" /> : <Copy className="h-3 w-3" />}
                <span>{copiedCode ? 'Copied' : 'Export'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowImport((v) => !v);
                  setImportMsg(null);
                }}
                className="inline-flex items-center gap-1 rounded border border-[#20242c] bg-[#16191f] px-2 py-1 text-[11px] text-[#9aa3b2] hover:border-[#3d4452] hover:text-[#eceef2]"
              >
                <Upload className="h-3 w-3" />
                <span>Import</span>
              </button>
            </div>
          </div>
          {showImport && (
            <div className="space-y-1.5">
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="Paste tt2:... code"
                  className="font-mono-num min-w-0 flex-1 rounded border border-[#20242c] bg-[#16191f] px-2 py-1.5 text-[11px] text-[#eceef2] focus:border-[#3d4452] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleImportCode}
                  className="rounded bg-[#eceef2] px-2.5 py-1 text-[11px] font-medium text-[#0b0c0e] hover:bg-white"
                >
                  Apply
                </button>
              </div>
              {importMsg && (
                <p className={`text-[11px] ${importMsg === 'Settings imported.' ? 'text-[#4ade80]' : 'text-[#f87171]'}`}>
                  {importMsg}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {showCalc && (
        <CapacityModal
          currentCapacity={settings.capacity}
          onClose={() => setShowCalc(false)}
          onApply={(capacity) => {
            trackEvent('capacity_calc_apply');
            onChange({ capacity });
          }}
        />
      )}
    </section>
  );
});
