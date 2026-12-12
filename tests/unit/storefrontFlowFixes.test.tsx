// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import type { PublicPortfolio } from '@/app/public-actions';

vi.mock('next/image', () => ({
  default: ({ alt, src }: { alt?: string; src: string }) => <img alt={alt || ''} src={src} />,
}));

import PortfolioView from '@/components/studio/PortfolioView/PortfolioView';

const BASE_PORTFOLIO: PublicPortfolio = {
  isPremium: true,
  shop: {
    id: 'shop-01',
    name: 'Kano Bespoke House',
    slug: 'kano-bespoke',
    phone: '+2348012345678',
    address: '14 Zoo Road, Kano',
    currency: 'NGN',
    logoUrl: undefined,
    portfolioAccent: 'indigo',
    tagline: 'Hand-drafted silhouettes built to last.',
    bio: 'Crafting traditional and ceremonial garments since 2019.',
    foundedYear: 2019,
  },
  outfits: [
    {
      id: 'outfit-a',
      title: 'Royal Agbada',
      category: 'Agbada',
      startingPrice: 185000,
      materials: '3-piece hand-embroidered guinea brocade',
      storyModeEnabled: false,
      storyCaption: null,
      storyPhotos: [],
      isVerifiedCommission: true,
      displayPhotos: [
        { url: '/img/agbada-front.jpg', angle: 'front' },
        { url: '/img/agbada-back.jpg', angle: 'back' },
      ],
    },
    {
      id: 'outfit-b',
      title: 'Classic Senator',
      category: 'Senator',
      startingPrice: 95000,
      materials: 'Cashmere wool',
      storyModeEnabled: false,
      storyCaption: null,
      storyPhotos: [],
      isVerifiedCommission: false,
      displayPhotos: [
        { url: '/img/senator-front.jpg', angle: 'front' },
      ],
    },
  ],
  stats: { completed: 42, onTimePercent: 98, stylesCount: 12 },
  testimonials: [],
  ratingSummary: { average: 4.9, count: 14 },
};

describe('Public Storefront Flow & Operational Fixes', () => {
  afterEach(() => {
    cleanup();
  });

  it('State 1 (Rich Data): renders hero WhatsApp CTA + Explore Lookbook link, suppresses FAB when embedded, and resets photo index on ArrowRight', () => {
    const { rerender } = render(<PortfolioView portfolio={BASE_PORTFOLIO} />);

    // Hero primary CTA + Lookbook bridge + Est. year + Bio
    expect(screen.getByRole('link', { name: /^Commission on WhatsApp$/i })).toBeDefined();
    const lookbookLinks = screen.getAllByRole('link', { name: /Lookbook/i });
    expect(lookbookLinks.some((a) => a.getAttribute('href') === '/catalogue/kano-bespoke')).toBe(true);
    expect(screen.getAllByText(/Est\. 2019/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/About Our Shop/i)).toBeDefined();

    // Public mode mounts floating WhatsApp FAB
    expect(screen.getByRole('link', { name: /Chat on WhatsApp/i })).toBeDefined();

    // Open Outfit A, switch to BACK angle, then press ArrowRight to Outfit B
    fireEvent.click(screen.getByRole('button', { name: /View outfit: Royal Agbada/i }));
    fireEvent.click(screen.getByRole('button', { name: /^BACK$/i }));
    fireEvent.keyDown(window, { key: 'ArrowRight' });

    // Modal should now display Outfit B cleanly with its front image (index 0)
    const dialog = screen.getByRole('dialog', { name: /Creation story/i });
    const modalImg = within(dialog).getByAltText('Classic Senator');
    expect(modalImg.getAttribute('src')).toBe('/img/senator-front.jpg');
    fireEvent.keyDown(window, { key: 'Escape' });

    // Embedded mode (inside /portfolio studio preview) must NOT leak floating FAB
    rerender(<PortfolioView portfolio={BASE_PORTFOLIO} embedded />);
    expect(screen.queryByRole('link', { name: /Chat on WhatsApp/i })).toBeNull();
  });

  it('State 2 (Sparse Data): omits empty About Our Shop section when only tagline & foundedYear are set without bio', () => {
    const sparsePortfolio: PublicPortfolio = {
      ...BASE_PORTFOLIO,
      shop: {
        ...BASE_PORTFOLIO.shop,
        bio: undefined,
        tagline: 'Clean lines, tailored by hand.',
        foundedYear: 2021,
      },
      outfits: [],
    };

    render(<PortfolioView portfolio={sparsePortfolio} />);

    expect(screen.getByText(/Est\. 2021/i)).toBeDefined();
    expect(screen.queryByText(/About Our Shop/i)).toBeNull();
    expect(screen.getByText('Work In Progress')).toBeDefined();
  });

  it('State 3 (Edge-Case Data): gracefully falls back to Lookbook CTA when shop phone is missing', () => {
    const noPhonePortfolio: PublicPortfolio = {
      ...BASE_PORTFOLIO,
      shop: {
        ...BASE_PORTFOLIO.shop,
        phone: '',
      },
    };

    render(<PortfolioView portfolio={noPhonePortfolio} />);

    expect(screen.queryByRole('link', { name: /Commission on WhatsApp/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /Chat on WhatsApp/i })).toBeNull();
    expect(screen.getByRole('link', { name: /Browse Style Lookbook/i })).toBeDefined();
  });
});

