'use client';

import React, { useId } from 'react';
import {
  getActiveSeasonalAccent,
  type SeasonalAccentId,
} from '@/lib/seasonalTheme';
import styles from './SeasonalLogoWrap.module.css';

interface SeasonalLogoWrapProps {
  children: React.ReactNode;
  /** Visual scale matching the wrapped logo:
   *  - 'sm': DesktopTopNav (26px logo)
   *  - 'md': Mobile TopBar (42px glass circle)
   *  - 'lg': Larger auth/hero logos (64px+) */
  size?: 'sm' | 'md' | 'lg';
  /** Override the active seasonal accent ('auto' follows lib/seasonalTheme.ts). */
  accent?: SeasonalAccentId | 'auto';
  /** Optional reference date (primarily for deterministic testing). */
  now?: Date;
  className?: string;
}

function ChristmasCapSvg({ className }: { className: string }) {
  const uid = useId().replace(/:/g, '');
  const velvetId = `xmas-velvet-${uid}`;
  const shadowId = `xmas-shadow-${uid}`;
  const highlightId = `xmas-hi-${uid}`;
  const furId = `xmas-fur-${uid}`;
  const pomId = `xmas-pom-${uid}`;

  return (
    <svg
      viewBox="0 0 72 52"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      focusable="false"
      data-seasonal-accent="christmas"
    >
      <defs>
        <linearGradient id={velvetId} x1="10" y1="6" x2="56" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F43F5E" />
          <stop offset="42%" stopColor="#DC2626" />
          <stop offset="100%" stopColor="#881337" />
        </linearGradient>
        <linearGradient id={shadowId} x1="30" y1="20" x2="58" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7F1D1D" stopOpacity="0" />
          <stop offset="100%" stopColor="#450A0A" stopOpacity="0.48" />
        </linearGradient>
        <linearGradient id={highlightId} x1="14" y1="8" x2="38" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.46" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={furId} x1="29" y1="27" x2="29" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#F8FAFC" />
          <stop offset="100%" stopColor="#E2E8F0" />
        </linearGradient>
        <radialGradient id={pomId} cx="34%" cy="28%" r="70%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#F1F5F9" />
          <stop offset="100%" stopColor="#CBD5E1" />
        </radialGradient>
      </defs>

      {/* Curved contact shadow that hugs the round glass orb beneath the arched cuff */}
      <path
        d="M6.5 42.5 Q29 33.5 51.5 42.5 Q29 37.5 6.5 42.5 Z"
        fill="#0F172A"
        opacity="0.24"
      />

      {/* Solid velvet crown extending down behind the arched cuff (zero pass-through gaps) */}
      <path
        d="M8.5 39 C9 18, 22 4, 42 5.5 C54 6.5, 61 13, 64 22.5 C57 19.5, 51 22, 49.5 29 C49 33, 50 36, 50 39 Q29 30 8.5 39 Z"
        fill={`url(#${velvetId})`}
      />

      {/* Tail fold depth */}
      <path
        d="M36 28 C44 20.5, 53 17, 61.5 20.5 C56.5 20.5, 51 23, 49.5 29 C49 33, 50 36, 50 39 L36 33 Z"
        fill={`url(#${shadowId})`}
      />

      {/* Soft velvet sheen on upper left */}
      <path
        d="M14 31 C16 15, 27 8.5, 41 9.5 C33 13, 24 20, 19 31 Z"
        fill={`url(#${highlightId})`}
      />

      {/* Delicate gold bespoke stitch detail curving with the arched brim */}
      <path
        d="M9.5 36.2 Q29 27.8 48.5 36.2"
        stroke="#F59E0B"
        strokeWidth="1.35"
        strokeDasharray="3 2.2"
        strokeLinecap="round"
        opacity="0.95"
      />

      {/* Arched plush fur brim shaped to match the round dome of the 42px glass circle */}
      <path
        d="M4.5 38.5 C5 34.5, 9 32, 13.5 31.2 C18.5 28.4, 24 27.2, 29 27.2 C34 27.2, 39.5 28.4, 44.5 31.2 C49 32, 53 34.5, 53.5 38.5 C53.8 41.8, 50.8 44.2, 47.2 43.2 C41.5 39.6, 35.5 37.8, 29 37.8 C22.5 37.8, 16.5 39.6, 10.8 43.2 C7.2 44.2, 4.2 41.8, 4.5 38.5 Z"
        fill={`url(#${furId})`}
        stroke="#CBD5E1"
        strokeWidth="0.75"
      />

      {/* Plush pom-pom hanging softly off the right side */}
      <circle
        cx="64"
        cy="25.5"
        r="6.2"
        fill={`url(#${pomId})`}
        stroke="#CBD5E1"
        strokeWidth="0.75"
      />
    </svg>
  );
}

/**
 * Reusable plug-and-play seasonal wrapper for brand logos.
 * Wrap any `<BrandIcon />` (mobile TopBar, DesktopTopNav, etc.) to automatically
 * render the active festive accent with zero layout shift or click interference.
 */
export default function SeasonalLogoWrap({
  children,
  size = 'md',
  accent = 'auto',
  now,
  className = '',
}: SeasonalLogoWrapProps) {
  const activeAccent = getActiveSeasonalAccent(now, accent);

  return (
    <span className={`${styles.wrap} ${className}`}>
      {children}
      {activeAccent === 'christmas' && (
        <ChristmasCapSvg
          className={`${styles.christmasCap} ${
            size === 'sm'
              ? styles.christmasCapSm
              : size === 'lg'
                ? styles.christmasCapLg
                : styles.christmasCapMd
          }`}
        />
      )}
    </span>
  );
}

