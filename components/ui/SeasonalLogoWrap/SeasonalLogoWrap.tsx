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
      viewBox="0 0 58 42"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      focusable="false"
      data-seasonal-accent="christmas"
    >
      <defs>
        <linearGradient id={velvetId} x1="8" y1="4" x2="48" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F43F5E" />
          <stop offset="45%" stopColor="#DC2626" />
          <stop offset="100%" stopColor="#881337" />
        </linearGradient>
        <linearGradient id={shadowId} x1="28" y1="12" x2="50" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7F1D1D" stopOpacity="0" />
          <stop offset="100%" stopColor="#450A0A" stopOpacity="0.45" />
        </linearGradient>
        <linearGradient id={highlightId} x1="12" y1="6" x2="32" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={furId} x1="24" y1="16" x2="24" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#F8FAFC" />
          <stop offset="100%" stopColor="#E2E8F0" />
        </linearGradient>
        <radialGradient id={pomId} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="70%" stopColor="#F1F5F9" />
          <stop offset="100%" stopColor="#CBD5E1" />
        </radialGradient>
      </defs>

      {/* Curved contact shadow resting directly on the glass circle forehead */}
      <path
        d="M5 27.8 Q24 20.8 43 27.8 Q24 23.8 5 27.8 Z"
        fill="#0F172A"
        opacity="0.22"
      />

      {/* Full opaque velvet crown covering the entire top dome with zero pass-through */}
      <path
        d="M5.5 25 C6.5 11.5, 17 4, 33 4.5 C43.5 4.8, 49.5 9.5, 52 16 C46.5 14, 42.5 16.5, 42 22.5 L42.5 25 Q24 18 5.5 25 Z"
        fill={`url(#${velvetId})`}
      />

      {/* Drooping tail fold shadow */}
      <path
        d="M31 19 C38 13.5, 45 11.5, 50.5 14.8 C46 14.4, 42.5 16.8, 42 22.5 L42.5 25 L31 21 Z"
        fill={`url(#${shadowId})`}
      />

      {/* Subtle velvet sheen along upper crown */}
      <path
        d="M10.5 19.5 C12.5 10.5, 20.5 6.5, 32 7.2 C25.5 9.5, 18.5 13.5, 14.5 20 Z"
        fill={`url(#${highlightId})`}
      />

      {/* Gold bespoke stitch line curving cleanly along the brim seam */}
      <path
        d="M6.5 23.2 Q24 16.2 41.5 23.2"
        stroke="#F59E0B"
        strokeWidth="1.15"
        strokeDasharray="2.6 2"
        strokeLinecap="round"
        opacity="0.92"
      />

      {/* 44px-wide arched plush fur brim overhanging both rims of the 42px glass circle */}
      <path
        d="M2.2 25.5 C2.2 22.2, 5.2 20.2, 8.8 19.8 C13.5 17.2, 18.8 16.2, 24 16.2 C29.2 16.2, 34.5 17.2, 39.2 19.8 C42.8 20.2, 45.8 22.2, 45.8 25.5 C45.8 28.2, 43.2 29.8, 40.5 28.8 C35.2 25.6, 29.6 24.2, 24 24.2 C18.4 24.2, 12.8 25.6, 7.5 28.8 C4.8 29.8, 2.2 28.2, 2.2 25.5 Z"
        fill={`url(#${furId})`}
        stroke="#CBD5E1"
        strokeWidth="0.7"
      />

      {/* Plush pom-pom hanging naturally off the right side of the orb */}
      <circle
        cx="52.5"
        cy="17.8"
        r="4.6"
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

