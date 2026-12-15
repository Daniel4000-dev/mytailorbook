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
      viewBox="0 0 56 30"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      focusable="false"
      data-seasonal-accent="christmas"
    >
      <defs>
        <linearGradient id={velvetId} x1="8" y1="2" x2="46" y2="18" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F43F5E" />
          <stop offset="48%" stopColor="#DC2626" />
          <stop offset="100%" stopColor="#881337" />
        </linearGradient>
        <linearGradient id={shadowId} x1="28" y1="7" x2="47" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7F1D1D" stopOpacity="0" />
          <stop offset="100%" stopColor="#450A0A" stopOpacity="0.45" />
        </linearGradient>
        <linearGradient id={highlightId} x1="12" y1="3" x2="29" y2="12" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.46" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={furId} x1="24" y1="10" x2="24" y2="18" gradientUnits="userSpaceOnUse">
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

      {/* Soft 3D contact shadow curving gently along the glass sphere brow */}
      <path
        d="M8.5 15.6 Q24 18.8 39.5 15.6 Q24 17.6 8.5 15.6 Z"
        fill="#0F172A"
        opacity="0.22"
      />

      {/* Opaque velvet crown sitting flush from x=8.2..39.8, peaking at y=1.5 (cy=-6.5px, inside TopBar) */}
      <path
        d="M8.2 13.8 C9.8 5.6, 17.8 1.2, 30.5 1.8 C39.5 2.2, 44.8 5.8, 47.5 10.8 C42.8 9.6, 40 11.2, 39.8 14.2 Q24 16.4 8.2 13.8 Z"
        fill={`url(#${velvetId})`}
      />

      {/* Drooping tail fold depth */}
      <path
        d="M29.5 11.2 C35.5 7.5, 41.5 6.8, 46.2 9.6 C42.5 9.6, 40 11.2, 39.8 14.2 L29.5 12.6 Z"
        fill={`url(#${shadowId})`}
      />

      {/* Subtle velvet highlight along upper left crown */}
      <path
        d="M12.8 11 C14.8 5.8, 21 3.4, 29.2 3.8 C24 5.5, 18.5 8, 15.6 11.5 Z"
        fill={`url(#${highlightId})`}
      />

      {/* Delicate gold bespoke stitch detail curving with the spherical brim */}
      <path
        d="M9.2 12.6 Q24 15.2 38.8 12.6"
        stroke="#F59E0B"
        strokeWidth="0.95"
        strokeDasharray="2.2 1.7"
        strokeLinecap="round"
        opacity="0.92"
      />

      {/* 3D spherical fur cuff: at cy=6.5px (y=14.5) the 42px glass ball spans x=8.8..39.2;
          cuff spans x=7.0..41.0 (~1.8px snug overhang on both rims) and curves gently forward */}
      <path
        d="M7.0 13.8 C6.8 11.8, 8.8 10.6, 11.4 11 C15.4 12.0, 19.7 12.5, 24 12.5 C28.3 12.5, 32.6 12.0, 36.6 11 C39.2 10.6, 41.2 11.8, 41.0 13.8 C40.8 15.8, 38.8 16.8, 36.4 16.3 C32.3 17.2, 28.2 17.6, 24 17.6 C19.8 17.6, 15.7 17.2, 11.6 16.3 C9.2 16.8, 7.2 15.8, 7.0 13.8 Z"
        fill={`url(#${furId})`}
        stroke="#CBD5E1"
        strokeWidth="0.65"
      />

      {/* Plush pom-pom hanging softly off the upper-right rim */}
      <circle
        cx="48.2"
        cy="12.2"
        r="3.7"
        fill={`url(#${pomId})`}
        stroke="#CBD5E1"
        strokeWidth="0.65"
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

