import { Inter, Manrope, DM_Sans, DM_Serif_Display } from 'next/font/google';

/** Self-hosted via next/font/google — no third-party round-trip to
 *  fonts.googleapis.com before text can render.
 *  Brand Typography System:
 *  - Inter (--font-inter): Primary app UI font
 *  - Manrope (--font-manrope): Numeric / money balance & KPI font
 *  - DM Sans (--font-dm-sans): Editorial marketing sans font
 *  - DM Serif Display (--font-dm-serif): Editorial marketing italic display accent */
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

export const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-dm-sans',
  display: 'swap',
});

export const dmSerifDisplay = DM_Serif_Display({
  subsets: ['latin'],
  weight: ['400'],
  style: ['normal', 'italic'],
  variable: '--font-dm-serif',
  display: 'swap',
});
