import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ThemeProvider } from '@/contexts/ThemeContext';
import Header from '@/components/marketing/Header/Header';
import { ProductShowcase } from '@/components/marketing/ProductShowcase';
import { FeatureAlternatingList } from '@/components/marketing/FeatureAlternatingList';
import { FaqGrid } from '@/components/marketing/FaqGrid';
import { ClosingBanner } from '@/components/marketing/ClosingBanner';
import { PricingCards } from '@/components/marketing/PricingCards';
import { ContactForm } from '@/components/marketing/ContactForm';
import HomePageContent from '@/app/(marketing)/_components/HomePageContent';
import FeaturesPageContent from '@/app/(marketing)/features/_components/FeaturesPageContent';
import PricingPageContent from '@/app/(marketing)/pricing/_components/PricingPageContent';
import AboutPageContent from '@/app/(marketing)/about/_components/AboutPageContent';
import ContactPageContent from '@/app/(marketing)/contact/_components/ContactPageContent';
import {
  FREE_MONTHLY_ORDER_LIMIT,
  PREMIUM_MONTHLY_PRICE_NGN,
  PREMIUM_YEARLY_PRICE_NGN,
} from '@/lib/subscription';

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
}));

vi.mock('next/image', () => ({
  default: ({
    src,
    alt,
    className,
  }: {
    src: string;
    alt: string;
    className?: string;
    width?: number;
    height?: number;
    priority?: boolean;
    sizes?: string;
  }) => <img src={src} alt={alt} className={className} />,
}));

describe('Marketing Refresh V2 Component Mount & Integration Suite (Rich, Sparse, Edge-Case)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  describe('Rich Data State: Full Marketing Pages & Interactive Surfaces', () => {
    it('mounts HomePageContent with hero, beveled device frames, friction cards, workflow, pricing, and FAQs', () => {
      render(<HomePageContent />);

      expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(
        /Your sewing is already great\. Now your shop runs like it\./i
      );

      // Verify existing beveled device frames are used in ProductShowcase
      const images = screen.getAllByRole('img');
      const srcs = images.map((img) => img.getAttribute('src'));
      expect(srcs).toContain('/images/marketing/framed-measurement-vault.png');
      expect(srcs).toContain('/images/marketing/framed-production-board.png');
      expect(srcs).toContain('/images/marketing/framed-order-tracking.png');

      // Verify workflow, feature highlights, pricing preview, and FAQ sections
      expect(screen.getByText(/How your workshop runs from tomorrow\./i)).toBeTruthy();
      expect(screen.getByText(/A plan for every workshop\./i)).toBeTruthy();
      expect(screen.getByText(/Good questions\. Straight answers\./i)).toBeTruthy();
    });

    it('mounts FeaturesPageContent with all core and premium features', () => {
      render(<FeaturesPageContent />);

      expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(
        /Your craft creates beauty\. Now your shop runs with calm, undeniable control\./i
      );
      expect(screen.getByText(/Measurement Vault/i)).toBeTruthy();
      expect(screen.getAllByText(/Premium feature/i).length).toBeGreaterThanOrEqual(1);
    });

    it('mounts PricingPageContent and toggles Monthly <-> Yearly pricing interactively', () => {
      render(<PricingPageContent />);

      const monthlyFormatted = `₦${PREMIUM_MONTHLY_PRICE_NGN.toLocaleString('en-NG')}`;
      const yearlyFormatted = `₦${PREMIUM_YEARLY_PRICE_NGN.toLocaleString('en-NG')}`;

      expect(screen.getAllByText(new RegExp(monthlyFormatted)).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(new RegExp(`${FREE_MONTHLY_ORDER_LIMIT} orders per month`)).length).toBeGreaterThanOrEqual(1);

      const yearlyBtn = screen.getByRole('button', { name: /Yearly/i });
      const monthlyBtn = screen.getByRole('button', { name: /Monthly/i });

      expect(monthlyBtn.getAttribute('aria-pressed')).toBe('true');
      expect(yearlyBtn.getAttribute('aria-pressed')).toBe('false');

      fireEvent.click(yearlyBtn);

      expect(yearlyBtn.getAttribute('aria-pressed')).toBe('true');
      expect(monthlyBtn.getAttribute('aria-pressed')).toBe('false');
      expect(screen.getAllByText(new RegExp(yearlyFormatted)).length).toBeGreaterThanOrEqual(1);

      fireEvent.click(monthlyBtn);
      expect(screen.getAllByText(new RegExp(monthlyFormatted)).length).toBeGreaterThanOrEqual(1);
    });

    it('mounts AboutPageContent with origin illustration and Adire indigo workshop photography', () => {
      render(<AboutPageContent />);

      expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(
        /Beautiful clothes deserve better-run businesses\./i
      );
      const srcs = screen.getAllByRole('img').map((img) => img.getAttribute('src'));
      expect(srcs).toContain('/illustrations/about-origin-shirt.svg');
      expect(srcs).toContain('/images/marketing/adire-indigo-dyeing.jpg');
    });

    it('mounts ContactPageContent and composes mailto URL on form submission', () => {
      const originalLocation = window.location;
      const mockHrefSetter = vi.fn();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: {
          ...originalLocation,
          set href(val: string) {
            mockHrefSetter(val);
          },
          get href() {
            return '';
          },
        },
      });

      try {
        render(<ContactPageContent />);

        fireEvent.change(screen.getByLabelText(/Your name/i), {
          target: { value: 'Adaeze Okonkwo' },
        });
        fireEvent.change(screen.getByLabelText(/Your email/i), {
          target: { value: 'adaeze@example.com' },
        });
        fireEvent.change(screen.getByLabelText(/Message/i), {
          target: { value: 'We run a 6-tailor workshop in Lagos.' },
        });

        fireEvent.submit(screen.getByRole('button', { name: /Open email app/i }).closest('form')!);

        expect(mockHrefSetter).toHaveBeenCalledTimes(1);
        const mailtoUrl = mockHrefSetter.mock.calls[0][0] as string;
        expect(mailtoUrl).toContain('mailto:');
        expect(mailtoUrl).toContain(encodeURIComponent('MyStitchBook inquiry from Adaeze Okonkwo'));
        expect(mailtoUrl).toContain(encodeURIComponent('adaeze@example.com'));
      } finally {
        Object.defineProperty(window, 'location', {
          configurable: true,
          value: originalLocation,
        });
      }
    });

    it('mounts Header wrapped in ThemeProvider and toggles theme and mobile menu', () => {
      render(
        <ThemeProvider>
          <Header />
        </ThemeProvider>
      );

      const themeButtons = screen.getAllByRole('button', { name: /Toggle color theme/i });
      expect(themeButtons.length).toBeGreaterThanOrEqual(1);

      fireEvent.click(themeButtons[0]);
      expect(localStorage.getItem('sf-theme')).toBe('dark');
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

      fireEvent.click(themeButtons[0]);
      expect(localStorage.getItem('sf-theme')).toBe('light');
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');

      const menuBtn = screen.getByRole('button', { name: /Open menu/i });
      fireEvent.click(menuBtn);
      expect(screen.getByRole('button', { name: /Close menu/i })).toBeTruthy();
      expect(screen.getAllByRole('button', { name: /Toggle color theme/i }).length).toBe(2);
    });
  });

  describe('Sparse Data State: Minimal Prop Configurations', () => {
    it('renders reusable components cleanly with minimal required props', () => {
      render(
        <div>
          <ProductShowcase
            items={[
              {
                key: 'single',
                src: '/images/marketing/framed-measurement-vault.png',
                alt: 'Single screen',
                heading: 'Single screen',
                body: 'Minimal showcase entry.',
              },
            ]}
          />
          <FeatureAlternatingList
            items={[
              {
                eyebrow: '01 · Minimal',
                title: 'Single feature',
                body: 'Short body.',
                artSrc: '/illustrations/feature-vault.svg',
                artAlt: 'Vault art',
                bullets: ['One bullet'],
              },
            ]}
          />
          <FaqGrid
            eyebrow="Questions"
            title="Short FAQ"
            items={[{ q: 'Is it fast?', a: 'Yes.' }]}
          />
          <ClosingBanner
            eyebrow="Start"
            title="Simple CTA"
            body="Minimal closing banner."
            primaryCta={{ label: 'Go', href: '/signup' }}
            contained
          />
          <PricingCards showToggle={false} showTrustBar={false} showPricingPageLink={false} />
        </div>
      );

      expect(screen.getByText('Single screen')).toBeTruthy();
      expect(screen.getByText('Single feature')).toBeTruthy();
      expect(screen.getByText('Is it fast?')).toBeTruthy();
      expect(screen.getByText('Simple CTA')).toBeTruthy();
      expect(screen.queryByRole('group', { name: /Billing period/i })).toBeNull();
      expect(screen.queryByText(/Premium feature/i)).toBeNull();
    });
  });

  describe('Edge-Case Data State: Empty Lists & Malformed/Blank Inputs', () => {
    it('handles empty arrays in ProductShowcase, FeatureAlternatingList, and FaqGrid without crashing', () => {
      render(
        <div>
          <ProductShowcase items={[]} />
          <FeatureAlternatingList items={[]} variant="sections" />
          <FaqGrid eyebrow="Empty" title="No questions yet" items={[]} />
        </div>
      );

      expect(screen.getByText('No questions yet')).toBeTruthy();
      expect(screen.queryAllByRole('article')).toHaveLength(0);
    });

    it('falls back to Website Visitor and safely encodes special characters in ContactForm', () => {
      const originalLocation = window.location;
      const mockHrefSetter = vi.fn();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: {
          ...originalLocation,
          set href(val: string) {
            mockHrefSetter(val);
          },
          get href() {
            return '';
          },
        },
      });

      try {
        render(<ContactForm />);

        fireEvent.change(screen.getByLabelText(/Your name/i), {
          target: { value: '   ' },
        });
        fireEvent.change(screen.getByLabelText(/Message/i), {
          target: { value: 'Price & quote? <script>alert(1)</script>' },
        });

        fireEvent.submit(screen.getByRole('button', { name: /Open email app/i }).closest('form')!);

        expect(mockHrefSetter).toHaveBeenCalledTimes(1);
        const mailtoUrl = mockHrefSetter.mock.calls[0][0] as string;
        expect(mailtoUrl).toContain(encodeURIComponent('MyStitchBook inquiry from Website Visitor'));
        expect(mailtoUrl).toContain(encodeURIComponent('Price & quote? <script>alert(1)</script>'));
      } finally {
        Object.defineProperty(window, 'location', {
          configurable: true,
          value: originalLocation,
        });
      }
    });
  });
});
