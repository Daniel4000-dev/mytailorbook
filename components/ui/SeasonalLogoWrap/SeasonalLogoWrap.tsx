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
      viewBox="0 0 88 72"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      focusable="false"
      data-seasonal-accent="christmas"
    >
      <defs>
        <linearGradient id={velvetId} x1="16" y1="10" x2="72" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FB7185" />
          <stop offset="22%" stopColor="#EF4444" />
          <stop offset="68%" stopColor="#DC2626" />
          <stop offset="100%" stopColor="#991B1B" />
        </linearGradient>
        <linearGradient id={shadowId} x1="44" y1="14" x2="75" y2="33" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7F1D1D" stopOpacity="0" />
          <stop offset="100%" stopColor="#450A0A" stopOpacity="0.48" />
        </linearGradient>
        <linearGradient id={highlightId} x1="20" y1="12" x2="42" y2="23" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.44" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={furId} x1="34" y1="21" x2="34" y2="34" gradientUnits="userSpaceOnUse">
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

      {/* Concentric sphere geometry: the 42px glass ball's center maps to SVG (34, 44) with R=21.
          The fur cuff arches UP over the forehead (y~21.5..27.5) and curves DOWN around both
          temples (y~27.5..33.5) past x=10.5 and x=57.5 so the ball wears the cap like a head.
          The red cone tapers into a graceful drooping tail with generous breathing space before
          the hanging pom-pom at (75.5, 33.5). */}

      {/* Soft curved contact shadow hugging the glass dome directly beneath the arched cuff */}
      <path
        d="M12.5 33.2 Q34 27.6 55.5 33.2 Q34 29.8 12.5 33.2 Z"
        fill="#0F172A"
        opacity="0.22"
      />

      {/* Full-bodied plush velvet red crown arching high over the dome and tapering into a free-hanging tail */}
      <path
        d="M13.2 29.5 C15.0 16.5, 24.0 11.0, 37.5 11.2 C50.5 11.4, 62.5 16.5, 73.8 30.8 C69.2 29.2, 65.0 29.0, 61.5 29.8 C58.8 25.5, 56.5 26.8, 54.8 29.5 Q34 23.6 13.2 29.5 Z"
        fill={`url(#${velvetId})`}
      />

      {/* Realistic fold crease shadow where the plush cone bends into the drooping tail */}
      <path
        d="M44.5 18.8 C54.0 15.5, 64.5 18.5, 73.2 30.4 C68.8 29.0, 64.8 28.9, 61.5 29.8 C58.5 25.2, 53.0 23.2, 46.5 23.8 Z"
        fill={`url(#${shadowId})`}
      />

      {/* Soft satin highlight along the upper-left curve of the crown */}
      <path
        d="M18.8 24.8 C21.2 16.2, 28.5 13.0, 38.0 13.2 C31.5 15.2, 25.5 18.8, 22.0 25.2 Z"
        fill={`url(#${highlightId})`}
      />

      {/* Delicate gold bespoke tailoring stitch curving along the arched hatband seam */}
      <path
        d="M15.2 26.6 Q34 20.6 52.8 26.6"
        stroke="#FBBF24"
        strokeWidth="0.95"
        strokeDasharray="2.3 1.9"
        strokeLinecap="round"
        opacity="0.88"
      />

      {/* Arched, cloud-fluffy white fur cuff wrapping down around both outer edges of the glass circle */}
      <path
        d="M10.4 31.6 C9.6 28.8, 11.8 26.6, 15.0 26.8 C18.2 24.4, 22.4 23.4, 26.2 23.4 C30.0 21.8, 38.0 21.8, 41.8 23.4 C45.6 23.4, 49.8 24.4, 53.0 26.8 C56.2 26.6, 58.4 28.8, 57.6 31.6 C56.8 34.4, 53.8 35.0, 51.0 33.4 C47.6 32.0, 43.8 30.6, 40.0 29.6 C36.4 28.8, 31.6 28.8, 28.0 29.6 C24.2 30.6, 20.4 32.0, 17.0 33.4 C14.2 35.0, 11.2 34.4, 10.4 31.6 Z"
        fill={`url(#${furId})`}
        stroke="#CBD5E1"
        strokeWidth="0.7"
      />

      {/* Generous fluffy white pom-pom hanging freely with clear space past the right cuff */}
      <circle
        cx="75.8"
        cy="33.4"
        r="5.6"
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

