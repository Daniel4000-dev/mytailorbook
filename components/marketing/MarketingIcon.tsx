import type { ReactNode } from 'react';

export type MarketingIconName = 'measure' | 'fabric' | 'board' | 'whatsapp' | 'receipt';

const PATHS: Record<MarketingIconName, ReactNode> = {
  measure: (
    <>
      <path d="M5 7h14M5 12h10M5 17h12" />
      <path d="M3 4h18v16H3z" />
    </>
  ),
  fabric: (
    <>
      <path d="M4 7h16v10H4z" />
      <path d="M4 7c4 4 8-4 12 0s4 0 4 0M4 12c4 4 8-4 12 0s4 0 4 0" />
    </>
  ),
  board: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16M15 4v16M5 8h2M11 8h2M17 8h2" />
    </>
  ),
  whatsapp: (
    <>
      <path d="M20 11.5a8 8 0 0 1-12 6.9L4 20l1.6-3.8A8 8 0 1 1 20 11.5Z" />
      <path d="M9 9c1 3 3 5 6 6" />
    </>
  ),
  receipt: (
    <>
      <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
      <path d="M9 8h6M9 12h6M9 16h3" />
    </>
  ),
};

export function MarketingIcon({ name }: { name: MarketingIconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

