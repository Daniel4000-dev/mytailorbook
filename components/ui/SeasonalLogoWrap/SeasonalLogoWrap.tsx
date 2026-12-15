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
      viewBox="0 0 80 68"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      focusable="false"
      data-seasonal-accent="christmas"
    >
      <defs>
        <linearGradient id={velvetId} x1="16" y1="8" x2="64" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FB7185" />
          <stop offset="22%" stopColor="#EF4444" />
          <stop offset="68%" stopColor="#DC2626" />
          <stop offset="100%" stopColor="#991B1B" />
        </linearGradient>
        <linearGradient id={shadowId} x1="40" y1="13" x2="67" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7F1D1D" stopOpacity="0" />
          <stop offset="100%" stopColor="#450A0A" stopOpacity="0.48" />
        </linearGradient>
        <linearGradient id={highlightId} x1="20" y1="11" x2="40" y2="23" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.44" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={furId} x1="34" y1="21" x2="34" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#F8FAFC" />
          <stop offset="100%" stopColor="#E2E8F0" />
        </linearGradient>
        <radialGradient id={pomId} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#F1F5F9" />
          <stop offset="100%" stopColor="#CBD5E1" />
        </radialGradient>
      </defs>

      {/* Concentric geometry: the 42px glass ball's center maps to SVG (34, 43) with R=21.
          The 46.4px wide scalloped fur cuff wraps cleanly past both outer rims of the glass
          circle so the ball wears the cap with zero pass-through and zero top-edge clipping. */}

      {/* Soft curved contact shadow resting directly on the glass dome beneath the cuff */}
      <path
        d="M13 29.4 Q34 33.0 55 29.4 Q34 31.4 13 29.4 Z"
        fill="#0F172A"
        opacity="0.22"
      />

      {/* Full-bodied plush velvet red crown with natural drape to the right */}
      <path
        d="M13.5 26.5 C15.2 15.2, 23.8 10.6, 36.2 10.6 C48.2 10.6, 57.2 15.6, 65.0 25.4 C60.0 23.9, 56.2 24.8, 54.4 27.5 Q34 29.8 13.5 26.5 Z"
        fill={`url(#${velvetId})`}
      />

      {/* Depth fold shadow where the plush cone bends into the drooping tail */}
      <path
        d="M40.5 19.8 C48.5 15.8, 56.8 17.2, 64.0 24.8 C59.5 23.7, 56.2 24.8, 54.4 27.5 L41.5 25.0 Z"
        fill={`url(#${shadowId})`}
      />

      {/* Soft satin highlight along the upper-left crown */}
      <path
        d="M19.2 22.8 C21.8 15.2, 28.8 12.6, 37.2 12.8 C31.2 14.8, 25.8 17.8, 22.5 23.6 Z"
        fill={`url(#${highlightId})`}
      />

      {/* Delicate gold bespoke tailoring stitch along the velvet hatband just above the fur seam */}
      <path
        d="M15.8 21.8 Q34 23.6 52.2 21.8"
        stroke="#FBBF24"
        strokeWidth="0.95"
        strokeDasharray="2.3 1.9"
        strokeLinecap="round"
        opacity="0.88"
      />

      {/* Wide, cloud-fluffy white fur cuff overhanging both outer rims of the glass circle */}
      <path
        d="M11.0 26.8 C10.4 23.8, 13.2 21.8, 16.4 22.5 C19.6 21.6, 23.4 22.4, 26.8 23.3 C30.4 22.7, 37.6 22.7, 41.2 23.3 C44.6 22.4, 48.4 21.6, 51.6 22.5 C54.8 21.8, 57.6 23.8, 57.0 26.8 C56.6 29.6, 53.8 31.0, 50.8 30.3 C47.4 31.3, 43.4 31.6, 39.8 30.9 C36.4 31.6, 31.6 31.6, 28.2 30.9 C24.6 31.6, 20.6 31.3, 17.2 30.3 C14.2 31.0, 11.4 29.6, 11.0 26.8 Z"
        fill={`url(#${furId})`}
        stroke="#CBD5E1"
        strokeWidth="0.7"
      />

      {/* Fluffy white pom-pom hanging freely to the right of the glass ball */}
      <circle
        cx="67.0"
        cy="27.2"
        r="5.2"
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

  const isDesktopChristmas = activeAccent === 'christmas' && size === 'sm';

  return (
    <span className={`${styles.wrap} ${isDesktopChristmas ? styles.wrapSmChristmas : ''} ${className}`}>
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

