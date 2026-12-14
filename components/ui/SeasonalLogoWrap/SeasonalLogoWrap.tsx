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
  const highlightId = `xmas-hi-${uid}`;
  const furId = `xmas-fur-${uid}`;
  const pomId = `xmas-pom-${uid}`;

  return (
    <svg
      viewBox="0 0 64 46"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      focusable="false"
      data-seasonal-accent="christmas"
    >
      <defs>
        <linearGradient id={velvetId} x1="10" y1="6" x2="48" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EF4444" />
          <stop offset="52%" stopColor="#C81E1E" />
          <stop offset="100%" stopColor="#881337" />
        </linearGradient>
        <linearGradient id={highlightId} x1="16" y1="8" x2="36" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.42" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={furId} x1="6" y1="28" x2="46" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#F8FAFC" />
          <stop offset="100%" stopColor="#E2E8F0" />
        </linearGradient>
        <radialGradient id={pomId} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="70%" stopColor="#F1F5F9" />
          <stop offset="100%" stopColor="#CBD5E1" />
        </radialGradient>
      </defs>

      {/* Tailored velvet crown curving softly to the right tip */}
      <path
        d="M11 32 C12 16, 23 5, 39 7 C47 8, 52 13, 55 19 C50 18, 45 20, 44 25 C43 28, 44 30, 44 32 Z"
        fill={`url(#${velvetId})`}
      />

      {/* Subtle velvet sheen along upper crown */}
      <path
        d="M15 27 C17 15, 26 9, 38 10 C32 13, 24 19, 20 27 Z"
        fill={`url(#${highlightId})`}
      />

      {/* Delicate gold bespoke stitch line along the cuff seam */}
      <path
        d="M11.5 31.2 C22 28.4, 34 28.4, 43.5 31.2"
        stroke="#F59E0B"
        strokeWidth="1.2"
        strokeDasharray="2.5 2"
        strokeLinecap="round"
        opacity="0.9"
      />

      {/* Plush scalloped cream/white fur cuff */}
      <path
        d="M7 33.5 C7 30.2, 10.5 28.5, 14 29.2 C18 27.6, 24 27.5, 28 28.6 C32 27.4, 38 27.6, 42 29.3 C45.5 28.8, 48.5 30.8, 48 34 C47.5 37.2, 43.5 39, 39.5 38.2 C35 39.6, 29 39.6, 24.5 38.5 C19.5 39.6, 13.5 39.3, 10 37.8 C7.8 36.9, 7 35.3, 7 33.5 Z"
        fill={`url(#${furId})`}
        stroke="#CBD5E1"
        strokeWidth="0.7"
      />

      {/* Soft plush pom-pom at drooping tip */}
      <circle
        cx="55.5"
        cy="21.5"
        r="5.5"
        fill={`url(#${pomId})`}
        stroke="#CBD5E1"
        strokeWidth="0.7"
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
