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
        <linearGradient id={velvetId} x1="10" y1="6" x2="54" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F43F5E" />
          <stop offset="40%" stopColor="#DC2626" />
          <stop offset="100%" stopColor="#881337" />
        </linearGradient>
        <linearGradient id={shadowId} x1="28" y1="22" x2="54" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7F1D1D" stopOpacity="0" />
          <stop offset="100%" stopColor="#450A0A" stopOpacity="0.45" />
        </linearGradient>
        <linearGradient id={highlightId} x1="14" y1="8" x2="38" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={furId} x1="6" y1="30" x2="52" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#F8FAFC" />
          <stop offset="100%" stopColor="#CBD5E1" />
        </linearGradient>
        <radialGradient id={pomId} cx="34%" cy="28%" r="70%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#F1F5F9" />
          <stop offset="100%" stopColor="#CBD5E1" />
        </radialGradient>
      </defs>

      {/* Soft contact shadow cast onto the logo beneath the cuff */}
      <ellipse cx="29" cy="41.5" rx="22" ry="4.5" fill="#0F172A" opacity="0.22" />

      {/* Full velvet crown that hugs the top corner and droops gracefully */}
      <path
        d="M9 36 C10 16, 24 3, 44 5 C55 6, 61 13, 64 22 C57 19, 51 22, 49 28 C48 32, 49 34, 49 36 Z"
        fill={`url(#${velvetId})`}
      />

      {/* Fold depth where the tail bends over */}
      <path
        d="M36 28 C44 21, 52 17, 61 20 C56 20, 51 23, 49 28 C48 32, 49 34, 49 36 L36 35 Z"
        fill={`url(#${shadowId})`}
      />

      {/* Soft velvet sheen on upper left */}
      <path
        d="M14 30 C16 15, 27 8, 42 9 C34 12, 24 19, 19 30 Z"
        fill={`url(#${highlightId})`}
      />

      {/* Gold bespoke stitch detail right along the cuff seam */}
      <path
        d="M10.5 34.5 C23 30.8, 37 30.8, 48.5 34.5"
        stroke="#F59E0B"
        strokeWidth="1.4"
        strokeDasharray="3 2.2"
        strokeLinecap="round"
        opacity="0.95"
      />

      {/* Deep, curved plush fur cuff that wraps down over the logo corner */}
      <path
        d="M4.5 38.2 C4.2 34.2, 8.2 31.8, 12.8 32.6 C17.8 30.4, 24.5 30.2, 29.5 31.4 C34.8 30.1, 41.5 30.5, 46.2 32.8 C50.5 32.1, 54.2 34.6, 53.5 38.6 C52.8 42.6, 48 44.6, 43.2 43.4 C37.8 44.8, 31 44.8, 25.5 43.4 C19.8 44.7, 13 44.5, 8.6 42.8 C5.8 41.7, 4.6 40.1, 4.5 38.2 Z"
        fill={`url(#${furId})`}
        stroke="#CBD5E1"
        strokeWidth="0.8"
      />

      {/* Plush pom-pom at the drooping right tip */}
      <circle
        cx="63.5"
        cy="25"
        r="6.5"
        fill={`url(#${pomId})`}
        stroke="#CBD5E1"
        strokeWidth="0.8"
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

