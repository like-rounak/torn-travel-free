'use client';

import { memo } from 'react';
import type { CountryCode } from '@torn-travel/core';

interface CountryFlagProps {
  code: CountryCode | null;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'rect' | 'circle';
  className?: string;
}

const SIZES = {
  sm: 'w-4 h-[11px]',
  md: 'w-5 h-[14px]',
  lg: 'w-6 h-[17px]',
};

/**
 * Crisp inline vector flags for all 11 Torn destinations.
 * Renders identically across Windows, macOS, and Linux (unlike flag emojis).
 */
export const CountryFlag = memo(function CountryFlag({
  code,
  size = 'md',
  variant = 'rect',
  className = '',
}: CountryFlagProps) {
  const isCircle = variant === 'circle';
  const cls = isCircle
    ? `block h-full w-full ${className}`
    : `inline-block shrink-0 rounded-[2px] ring-1 ring-white/15 overflow-hidden ${SIZES[size]} ${className}`;
  const par = isCircle ? 'xMidYMid slice' : undefined;

  if (!code) {
    return (
      <svg viewBox="0 0 24 16" preserveAspectRatio={par} className={cls} aria-label="Torn">
        <rect width="24" height="16" fill="#1f232b" />
        <path d="M5 9.5L12 4l7 5.5v4.5h-4.5v-3.5h-5V14H5z" fill="#8b94a5" />
      </svg>
    );
  }

  switch (code) {
    case 'mex':
      return (
        <svg viewBox="0 0 24 16" preserveAspectRatio={par} className={cls} aria-label="Mexico">
          <rect width="8" height="16" fill="#006847" />
          <rect x="8" width="8" height="16" fill="#f5f5f5" />
          <rect x="16" width="8" height="16" fill="#ce1126" />
          <circle cx="12" cy="8" r="2.2" fill="#8c5a2b" />
          <circle cx="12" cy="7.5" r="1.2" fill="#5c3a1a" />
        </svg>
      );
    case 'cay':
      return (
        <svg viewBox="0 0 24 16" preserveAspectRatio={par} className={cls} aria-label="Cayman Islands">
          <rect width="24" height="16" fill="#012169" />
          {/* Union Jack canton */}
          <rect width="12" height="8" fill="#012169" />
          <path d="M0 0l12 8M12 0L0 8" stroke="#fff" strokeWidth="1.6" />
          <path d="M0 0l12 8M12 0L0 8" stroke="#c8102e" strokeWidth="0.8" />
          <path d="M6 0v8M0 4h12" stroke="#fff" strokeWidth="2.4" />
          <path d="M6 0v8M0 4h12" stroke="#c8102e" strokeWidth="1.3" />
          {/* Shield emblem */}
          <path d="M16 5.5h5v4c0 2-2.5 3.3-2.5 3.3S16 11.5 16 9.5z" fill="#1e88e5" stroke="#fff" strokeWidth="0.5" />
          <path d="M16 5.5h5v1.8h-5z" fill="#c8102e" />
          <path d="M16 9.2h5M16 10.6h4.4" stroke="#fff" strokeWidth="0.6" />
        </svg>
      );
    case 'can':
      return (
        <svg viewBox="0 0 24 16" preserveAspectRatio={par} className={cls} aria-label="Canada">
          <rect width="6" height="16" fill="#d80621" />
          <rect x="6" width="12" height="16" fill="#f5f5f5" />
          <rect x="18" width="6" height="16" fill="#d80621" />
          <path d="M12 3.4l.8 2.1 1.7-.7-.6 1.8 1.9.3-1.4 1.3.4 1.1-2.2-.3-.2 2.4h-.8l-.2-2.4-2.2.3.4-1.1-1.4-1.3 1.9-.3-.6-1.8 1.7.7z" fill="#d80621" />
        </svg>
      );
    case 'haw':
      return (
        <svg viewBox="0 0 24 16" preserveAspectRatio={par} className={cls} aria-label="Hawaii">
          <rect width="24" height="2" y="0" fill="#f5f5f5" />
          <rect width="24" height="2" y="2" fill="#c8102e" />
          <rect width="24" height="2" y="4" fill="#012169" />
          <rect width="24" height="2" y="6" fill="#f5f5f5" />
          <rect width="24" height="2" y="8" fill="#c8102e" />
          <rect width="24" height="2" y="10" fill="#012169" />
          <rect width="24" height="2" y="12" fill="#f5f5f5" />
          <rect width="24" height="2" y="14" fill="#c8102e" />
          <rect width="11" height="8" fill="#012169" />
          <path d="M0 0l11 8M11 0L0 8" stroke="#fff" strokeWidth="1.5" />
          <path d="M0 0l11 8M11 0L0 8" stroke="#c8102e" strokeWidth="0.7" />
          <path d="M5.5 0v8M0 4h11" stroke="#fff" strokeWidth="2.3" />
          <path d="M5.5 0v8M0 4h11" stroke="#c8102e" strokeWidth="1.2" />
        </svg>
      );
    case 'uni':
      return (
        <svg viewBox="0 0 24 16" preserveAspectRatio={par} className={cls} aria-label="United Kingdom">
          <rect width="24" height="16" fill="#012169" />
          <path d="M0 0l24 16M24 0L0 16" stroke="#fff" strokeWidth="3" />
          <path d="M0 0l24 16M24 0L0 16" stroke="#c8102e" strokeWidth="1.4" />
          <path d="M12 0v16M0 8h24" stroke="#fff" strokeWidth="4.4" />
          <path d="M12 0v16M0 8h24" stroke="#c8102e" strokeWidth="2.4" />
        </svg>
      );
    case 'arg':
      return (
        <svg viewBox="0 0 24 16" preserveAspectRatio={par} className={cls} aria-label="Argentina">
          <rect width="24" height="5.33" fill="#74acdf" />
          <rect y="5.33" width="24" height="5.34" fill="#f5f5f5" />
          <rect y="10.67" width="24" height="5.33" fill="#74acdf" />
          <circle cx="12" cy="8" r="1.9" fill="#f6b40e" />
        </svg>
      );
    case 'swi':
      return (
        <svg viewBox="0 0 24 16" preserveAspectRatio={par} className={cls} aria-label="Switzerland">
          <rect width="24" height="16" fill="#da291c" />
          <rect x="10.2" y="3.2" width="3.6" height="9.6" fill="#fff" />
          <rect x="7.2" y="6.2" width="9.6" height="3.6" fill="#fff" />
        </svg>
      );
    case 'jap':
      return (
        <svg viewBox="0 0 24 16" preserveAspectRatio={par} className={cls} aria-label="Japan">
          <rect width="24" height="16" fill="#f5f5f5" />
          <circle cx="12" cy="8" r="4.4" fill="#bc002d" />
        </svg>
      );
    case 'chi':
      return (
        <svg viewBox="0 0 24 16" preserveAspectRatio={par} className={cls} aria-label="China">
          <rect width="24" height="16" fill="#de2910" />
          <polygon points="5,2.5 5.7,4.7 8,4.7 6.1,6 6.8,8.2 5,6.8 3.2,8.2 3.9,6 2,4.7 4.3,4.7" fill="#ffde00" />
          <circle cx="9.8" cy="2.6" r="0.65" fill="#ffde00" />
          <circle cx="11.2" cy="4.2" r="0.65" fill="#ffde00" />
          <circle cx="11.2" cy="6.4" r="0.65" fill="#ffde00" />
          <circle cx="9.8" cy="8" r="0.65" fill="#ffde00" />
        </svg>
      );
    case 'uae':
      return (
        <svg viewBox="0 0 24 16" preserveAspectRatio={par} className={cls} aria-label="United Arab Emirates">
          <rect x="6" width="18" height="5.33" fill="#00732f" />
          <rect x="6" y="5.33" width="18" height="5.34" fill="#f5f5f5" />
          <rect x="6" y="10.67" width="18" height="5.33" fill="#111111" />
          <rect width="6" height="16" fill="#ff0000" />
        </svg>
      );
    case 'sou':
      return (
        <svg viewBox="0 0 24 16" preserveAspectRatio={par} className={cls} aria-label="South Africa">
          <rect width="24" height="8" fill="#e03c31" />
          <rect y="8" width="24" height="8" fill="#001489" />
          <path d="M0 0l9.5 8L0 16h3.2L12.7 9.6H24V6.4H12.7L3.2 0z" fill="#f5f5f5" />
          <path d="M0 0l9.5 8L0 16h2.2l9.2-7.2H24V7.2H11.4L2.2 0z" fill="#007749" />
          <path d="M0 2.6L6.4 8 0 13.4z" fill="#ffb81c" />
          <path d="M0 4.2L4.6 8 0 11.8z" fill="#111111" />
        </svg>
      );
  }
});
