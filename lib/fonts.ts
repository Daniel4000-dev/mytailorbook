import { Inter, Manrope } from 'next/font/google';

/** Self-hosted via next/font/google — no third-party round-trip to
 *  fonts.googleapis.com before text can render.
 *  Brand Typography System:
 *  - Inter (--font-inter): Primary UI & marketing font (headings + body)
 *  - Manrope (--font-manrope): Numeric / money balance & KPI font */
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
