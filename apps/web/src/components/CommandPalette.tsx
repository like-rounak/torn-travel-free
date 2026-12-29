'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Command, Search, X } from 'lucide-react';

export interface CommandAction {
  id: string;
  label: string;
  hint?: string;
  href?: string;
  run?: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  actions: CommandAction[];
  onClose: () => void;
}

export function CommandPalette({ open, actions, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const id = setTimeout(() => inputRef.current?.focus(), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(id);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter((a) => a.label.toLowerCase().includes(q) || a.hint?.toLowerCase().includes(q));
  }, [actions, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 px-4 pt-[12vh]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick command palette"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[460px] overflow-hidden rounded-xl border border-[#282d38] bg-[#0f1115] shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-[#20242c] px-3.5 py-2.5">
          <Search className="h-4 w-4 text-[#7c8596]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to action… (e.g. BETA, copy, share, userscript)"
            className="w-full bg-transparent text-[13px] text-[#eceef2] placeholder:text-[#677080] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="rounded p-1 text-[#7c8596] hover:text-[#eceef2]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[320px] overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="px-3 py-6 text-center text-[12px] text-[#7c8596]">No matching commands.</div>
          ) : (
            filtered.map((a) =>
              a.href ? (
                <Link
                  key={a.id}
                  href={a.href}
                  onClick={onClose}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13px] text-[#eceef2] transition hover:bg-[#1a1e26]"
                >
                  <span className="flex items-center gap-2">
                    <Command className="h-3.5 w-3.5 text-[#677080]" />
                    <span>{a.label}</span>
                  </span>
                  {a.hint && <span className="font-mono-num text-[11px] text-[#7c8596]">{a.hint}</span>}
                </Link>
              ) : (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    a.run?.();
                    onClose();
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13px] text-[#eceef2] transition hover:bg-[#1a1e26]"
                >
                  <span className="flex items-center gap-2">
                    <Command className="h-3.5 w-3.5 text-[#677080]" />
                    <span>{a.label}</span>
                  </span>
                  {a.hint && <span className="font-mono-num text-[11px] text-[#7c8596]">{a.hint}</span>}
                </button>
              ),
            )
          )}
        </div>
      </div>
    </div>
  );
}
