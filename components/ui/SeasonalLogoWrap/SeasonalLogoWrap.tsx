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
      viewBox="0 0 76 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      focusable="false"
      data-seasonal-accent="christmas"
    >
      <defs>
        <linearGradient id={velvetId} x1="16" y1="6" x2="60" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F43F5E" />
          <stop offset="45%" stopColor="#DC2626" />
          <stop offset="100%" stopColor="#881337" />
        </linearGradient>
        <linearGradient id={shadowId} x1="36" y1="12" x2="62" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7F1D1D" stopOpacity="0" />
          <stop offset="100%" stopColor="#450A0A" stopOpacity="0.48" />
        </linearGradient>
        <linearGradient id={highlightId} x1="18" y1="8" x2="38" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={furId} x1="32" y1="20" x2="32" y2="31" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="70%" stopColor="#F8FAFC" />
          <stop offset="100%" stopColor="#E2E8F0" />
        </linearGradient>
        <radialGradient id={pomId} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="70%" stopColor="#F1F5F9" />
          <stop offset="100%" stopColor="#CBD5E1" />
        </radialGradient>
      </defs>

      {/* Concentric geometry: the 42px glass ball's center sits at SVG (32, 42) with R=21
          (top pole at y=21). Rotating around (32, 42) keeps the cap 100% concentric with the ball. */}

      {/* Soft curved contact shadow resting directly on the glass dome beneath the cuff */}
      <path
        d="M15 28.4 Q32 32.4 49 28.4 Q32 30.8 15 28.4 Z"
        fill="#0F172A"
        opacity="0.22"
      />

      {/* Full, un-squashed velvet red cone rising cleanly above the ball and draping right */}
      <path
        d="M15.5 25 C17 12.5, 25.5 6.5, 38.5 7.2 C49.5 7.8, 56.5 12.2, 60.5 19 C54.5 17.2, 50 19.2, 49 24.5 L48.5 26 Q32 29.2 15.5 25 Z"
        fill={`url(#${velvetId})`}
      />

      {/* Realistic fold shadow where the plush cone bends into the drooping tail */}
      <path
        d="M38 19 C45 14, 52.5 13, 59 17.5 C54 17.2, 50 19.2, 49 24.5 L48.5 26 L38 22.5 Z"
        fill={`url(#${shadowId})`}
      />

      {/* Velvet highlight along upper left crown */}
      <path
        d="M20.5 21.5 C22.5 13.2, 29.5 9.5, 38.5 10 C32.5 12.2, 26.5 16, 23.5 22.5 Z"
        fill={`url(#${highlightId})`}
      />

      {/* Delicate gold bespoke tailoring stitch along the cuff seam */}
      <path
        d="M16.5 23.8 Q32 27.2 47.5 23.8"
        stroke="#F59E0B"
        strokeWidth="1.1"
        strokeDasharray="2.5 1.9"
        strokeLinecap="round"
        opacity="0.92"
      />

      {/* Plush cloud-like white fur cuff (38px wide: x=13..51) overhanging both outer rims of the ball */}
      <path
        d="M13 25.2 C12.8 22.2, 15.6 20.4, 18.8 21.0 C23.2 22.2, 27.6 22.8, 32 22.8 C36.4 22.8, 40.8 22.2, 45.2 21.0 C48.4 20.4, 51.2 22.2, 51 25.2 C50.8 28.2, 48.2 29.6, 45.0 29.0 C40.6 30.2, 36.3 30.8, 32 30.8 C27.7 30.8, 23.4 30.2, 19.0 29.0 C15.8 29.6, 13.2 28.2, 13 25.2 Z"
        fill={`url(#${furId})`}
        stroke="#CBD5E1"
        strokeWidth="0.75"
      />

      {/* Generous fluffy pom-pom hanging freely to the upper-right of the glass ball */}
      <circle
        cx="61.5"
        cy="20.8"
        r="5.0"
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

