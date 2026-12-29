'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Pencil, ShieldCheck, X } from 'lucide-react';
import type { TornKeyTier, UserTravelStatus } from '@torn-travel/core';
import { formatMoney } from '@/lib/format';
import { isTelemetryEnabled, setTelemetryEnabled, trackEvent } from '@/lib/telemetry';

interface ApiKeyModalProps {
  connected: boolean;
  user: UserTravelStatus | null;
  activeTier?: TornKeyTier;
  connecting: boolean;
  authError: string | null;
  onConnect: (apiKey: string) => Promise<void>;
  onDisconnect: () => void;
  onClose: () => void;
}

export function ApiKeyModal({
  connected,
  user,
  activeTier,
  connecting,
  authError,
  onConnect,
  onDisconnect,
  onClose,
}: ApiKeyModalProps) {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [editingKey, setEditingKey] = useState(false);
  const [telemetryOn, setTelemetryOn] = useState(true);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    setTelemetryOn(isTelemetryEnabled());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const toggleTelemetry = () => {
    const next = !telemetryOn;
    setTelemetryEnabled(next);
    setTelemetryOn(next);
    trackEvent('telemetry_toggle', next ? 'modal_on' : 'modal_off', true);
  };

  const tierLabel =
    activeTier === 'full'
      ? 'Full Access'
      : activeTier === 'limited'
        ? 'Limited Access'
        : activeTier === 'minimal'
          ? 'Minimal Access'
          : activeTier === 'public'
            ? 'Public Only'
            : null;
  const tierHasTimer = activeTier === 'minimal' || activeTier === 'limited' || activeTier === 'full';
  const tierHasMoney = activeTier === 'limited' || activeTier === 'full';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKeyInput.trim()) return;
    await onConnect(apiKeyInput.trim());
    setApiKeyInput('');
    setEditingKey(false);
  };

  const initial = user?.name?.trim()?.[0]?.toUpperCase() || 'T';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-t-xl border border-[#282d38] bg-[#111317] p-5 text-[13px] sm:rounded-lg">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-[15px] font-semibold text-[#eceef2]">
            {connected ? 'Profile & API key' : 'Connect Torn API key'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close API key modal"
            className="rounded p-1.5 text-[#677080] hover:text-[#eceef2]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-3 flex items-start gap-2 rounded border border-[#1f3328] bg-[#0f1a14] px-3 py-2 text-[11px] text-[#86efac]">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4ade80]" />
          <span>
            Local-only: saved solely in this browser&apos;s storage and sent directly to{' '}
            <code className="font-mono-num">api.torn.com</code>. Never stored on our server or database.
          </span>
        </div>

        <label className="mb-3 flex cursor-pointer items-center justify-between gap-2 rounded border border-[#20242c] bg-[#16191f] px-3 py-2 text-[11px] text-[#9aa3b2]">
          <span>
            Share anonymous trip accuracy (no name/ID/key){' '}
            <Link href="/privacy" className="text-[#93c5fd] hover:underline">
              details
            </Link>
          </span>
          <input
            type="checkbox"
            checked={telemetryOn}
            onChange={toggleTelemetry}
            aria-label="Share anonymous trip accuracy"
            className="h-4 w-4 shrink-0 accent-[#4ade80]"
          />
        </label>

        {connected ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#4ade80]/40 bg-[#4ade80]/12 text-[13px] font-semibold text-[#4ade80]">
                  {user?.profileImageUrl && !avatarFailed ? (
                    <img
                      src={user.profileImageUrl}
                      alt={user.name}
                      width={32}
                      height={32}
                      onError={() => setAvatarFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    initial
                  )}
                </div>
                <div className="min-w-0">
                  <div className="truncate font-medium text-[#eceef2]">{user?.name}</div>
                  {user?.tornId ? (
                    <div className="font-mono-num text-[11px] text-[#677080]">#{user.tornId}</div>
                  ) : null}
                </div>
              </div>
              {tierLabel && (
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium ${
                    activeTier === 'limited'
                      ? 'bg-[#4ade80]/15 text-[#4ade80]'
                      : activeTier === 'full'
                        ? 'bg-[#fbbf24]/15 text-[#fbbf24]'
                        : 'bg-[#232730] text-[#9aa3b2]'
                  }`}
                >
                  {tierLabel}
                </span>
              )}
            </div>

            {activeTier === 'full' && (
              <p className="rounded border border-[#3a3320] bg-[#1a1710] px-2.5 py-1.5 text-[11px] text-[#e5c07b]">
                A Limited key gives the exact same travel data with less account access.
              </p>
            )}

            <div className="space-y-1.5 rounded border border-[#20242c] bg-[#16191f] px-3 py-2.5 text-[12px]">
              <div className="flex items-center justify-between text-[#9aa3b2]">
                <span>Location &amp; status</span>
                <span className="text-[#4ade80]">On</span>
              </div>
              <div className="flex items-center justify-between text-[#9aa3b2]">
                <span>Exact timer &amp; auto capacity</span>
                <span className={tierHasTimer ? 'text-[#4ade80]' : 'text-[#4c5463]'}>
                  {tierHasTimer ? 'On' : 'Minimal+'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[#9aa3b2]">
                <span>Wallet cash &amp; bag slots</span>
                <span className={tierHasMoney ? 'text-[#4ade80]' : 'text-[#4c5463]'}>
                  {tierHasMoney ? 'On' : 'Limited access'}
                </span>
              </div>
            </div>

            <div className="space-y-1.5 text-[12px]">
              {(user?.bagCapacityBase ?? user?.capacityHint) !== undefined && (
                <div className="flex justify-between rounded border border-[#20242c] bg-[#16191f] px-3 py-2 text-[#9aa3b2]">
                  <span>Detected capacity</span>
                  <span className="font-mono-num text-[#eceef2]">
                    {user?.bagCapacityBase ?? user?.capacityHint}
                    {user?.bagCapacitySpecial ? ` (+${user.bagCapacitySpecial} special)` : ''}
                  </span>
                </div>
              )}
              {user?.bagFreeSlots !== undefined && (
                <div className="flex justify-between rounded border border-[#20242c] bg-[#16191f] px-3 py-2 text-[#9aa3b2]">
                  <span>Travel bag slots</span>
                  <span className="font-mono-num text-[#eceef2]">
                    {user.bagUsedSlots ?? 0} used · {user.bagFreeSlots} free
                  </span>
                </div>
              )}
              {user?.moneyOnHand !== undefined && (
                <div className="flex justify-between rounded border border-[#20242c] bg-[#16191f] px-3 py-2 text-[#9aa3b2]">
                  <span>Cash on hand</span>
                  <span className="font-mono-num text-[#eceef2]">{formatMoney(user.moneyOnHand)}</span>
                </div>
              )}
            </div>

            {editingKey ? (
              <form onSubmit={submit} className="space-y-2 rounded border border-[#282d38] bg-[#0e1014] p-2.5">
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="Paste new Torn API key"
                  autoComplete="off"
                  autoFocus
                  className="w-full rounded border border-[#20242c] bg-[#16191f] px-2.5 py-2 text-[12px] text-[#eceef2] focus:border-[#3d4452] focus:outline-none"
                />
                {authError && <p className="text-[11px] text-[#f87171]">{authError}</p>}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingKey(false);
                      setApiKeyInput('');
                    }}
                    className="px-2.5 py-1 text-[11px] text-[#9aa3b2] hover:text-[#eceef2]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={connecting}
                    className="rounded bg-[#eceef2] px-3 py-1 text-[11px] font-medium text-[#0b0c0e] hover:bg-white disabled:opacity-50"
                  >
                    {connecting ? 'Checking...' : 'Update key'}
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setEditingKey(true)}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-[#282d38] bg-[#16191f] px-3 py-2 text-[12px] text-[#9aa3b2] transition hover:border-[#3d4452] hover:text-[#eceef2]"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Swap API key</span>
              </button>
            )}

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={onDisconnect}
                className="py-1.5 text-[12px] text-[#f87171] hover:underline"
              >
                Remove from browser
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded bg-[#eceef2] px-4 py-1.5 text-[12px] font-medium text-[#0b0c0e] hover:bg-white"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <p className="text-[12px] text-[#7c8596]">
              <span className="text-[#9aa3b2]">Minimal</span> unlocks exact timers &amp; auto capacity.{' '}
              <span className="text-[#9aa3b2]">Limited</span> adds wallet cash &amp; live bag slots (recommended).
            </p>
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="Paste Torn API key"
              autoComplete="off"
              autoFocus
              className="w-full rounded border border-[#20242c] bg-[#16191f] px-3 py-2.5 text-[#eceef2] focus:border-[#3d4452] focus:outline-none"
            />
            {authError && <p className="text-[12px] text-[#f87171]">{authError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-2 text-[12px] text-[#9aa3b2] hover:text-[#eceef2]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={connecting}
                className="rounded bg-[#eceef2] px-4 py-2 text-[12px] font-medium text-[#0b0c0e] hover:bg-white disabled:opacity-50"
              >
                {connecting ? 'Checking...' : 'Connect'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
