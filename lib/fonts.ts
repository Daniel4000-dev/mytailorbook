import { Inter, Manrope } from 'next/font/google';

/** Self-hosted via next/font/google — no third-party round-trip to
 *  fonts.googleapis.com before text can render.
 *  Brand Typography System (single source of truth across app + marketing):
 *  - Inter (--font-inter): Primary heading & body font (--sf-font-heading / --sf-font-body)
 *  - Manrope (--font-manrope): Numeric / money balance, pricing & KPI font (--sf-font-numeric) */
export const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const manrope = Manrope({
  subsets: ['latin'],
  variable: '--font-manrope',
  display: 'swap',
});
