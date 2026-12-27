/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const mockPrefetch = vi.fn();
const mockLogout = vi.fn();
let mockPathname = '/dashboard';
let mockAuthState: {
  isOwner: boolean;
  user: { uid: string; name: string; email: string; role: 'OrgAdmin' | 'BranchManager' | 'Staff' | 'Accountant' } | null;
  logout: () => void;
};
let mockDataState: {
  currentShop: { id: string; name: string; logoUrl?: string; businessMode?: 'bespoke' | 'rtw' | 'hybrid' } | null;
  shops: Array<{ id: string; name: string; isPrimary?: boolean }>;
  activeBranchId: string | null;
  setActiveBranchId: (id: string) => void;
  isLoaded: boolean;
};

vi.mock('next/navigation', () => ({
  useRouter: () => ({ prefetch: mockPrefetch, push: vi.fn() }),
  usePathname: () => mockPathname,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => mockDataState,
}));

vi.mock('@/components/ui/OnlineIndicator/OnlineIndicator', () => ({
  default: () => <span data-testid="online-indicator">Online</span>,
}));

vi.mock('@/components/ui/BrandIcon/BrandIcon', () => ({
  default: ({ alt }: { alt?: string }) => <span data-testid="brand-icon">{alt}</span>,
}));

import DesktopTopNav from '@/components/layout/DesktopTopNav/DesktopTopNav';

describe('Vercel-Style DesktopTopNav Integration Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = '/dashboard';
    mockAuthState = {
      isOwner: true,
      user: { uid: 'owner-1', name: 'Adekunle Tailor', email: 'owner@mystitchbooks.com', role: 'OrgAdmin' },
      logout: mockLogout,
    };
    mockDataState = {
      currentShop: {
        id: 'shop-1',
        name: 'Baan Fashion House',
        logoUrl: 'https://example.com/baan-logo.png',
        businessMode: 'bespoke',
      },
      shops: [{ id: 'shop-1', name: 'Baan Fashion House', isPrimary: true }],
      activeBranchId: 'shop-1',
      setActiveBranchId: vi.fn(),
      isLoaded: true,
    };
  });

  afterEach(() => {
    cleanup();
  });

  it('Rich State: renders 6 clean top-level tabs on Overview without sub-tab clutter, plus New Order CTA and account menu', () => {
    render(<DesktopTopNav />);

    expect(screen.getByText('Baan Fashion House')).toBeTruthy();
    expect(screen.getByRole('link', { name: /New Order/i }).getAttribute('href')).toBe('/orders/new');
    // Far-right avatar renders the shop's uploaded logo
    const logoImg = screen.getByRole('img', { name: 'Baan Fashion House' });
    expect(logoImg.getAttribute('src')).toBe('https://example.com/baan-logo.png');

    expect(screen.getByRole('link', { name: 'Overview' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Production' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Customers' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Finance' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Storefront' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Settings' })).toBeTruthy();

    // No sub-navigation strip on Overview
    expect(screen.queryByRole('navigation', { name: /Section pages/i })).toBeNull();

    // Account dropdown opens and triggers logout
    fireEvent.click(screen.getByRole('button', { name: /Account menu/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Log Out/i }));
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it('Rich State: shows contextual sub-tabs when navigating inside Production and Finance', () => {
    mockPathname = '/fabrics';
    const { unmount } = render(<DesktopTopNav />);

    expect(screen.getByRole('link', { name: 'Production' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Production Board' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Cutting Table' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Calendar & Fittings' })).toBeTruthy();
    unmount();

    mockPathname = '/reports';
    render(<DesktopTopNav />);
    expect(screen.getByRole('link', { name: 'Finance' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Collections' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Cash Book' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Reports' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Quotes' })).toBeTruthy();
  });

  it('Sparse State: Accountant sees Finance & Customers without New Order CTA or Storefront', () => {
    mockAuthState = {
      isOwner: false,
      user: { uid: 'acc-1', name: 'Ngozi Okafor', email: 'ngozi@example.com', role: 'Accountant' },
      logout: mockLogout,
    };

    render(<DesktopTopNav />);

    expect(screen.queryByRole('link', { name: /New Order/i })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Storefront' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Finance' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Customers' })).toBeTruthy();
  });

  it('Edge-Case State: handles RTW mode and blank shop/user fields safely', () => {
    mockAuthState = {
      isOwner: true,
      user: { uid: 'u-edge', name: '', email: 'edge@example.com', role: 'OrgAdmin' },
      logout: mockLogout,
    };
    mockDataState = {
      currentShop: { id: 'shop-rtw', name: '', businessMode: 'rtw' },
      shops: [],
      activeBranchId: 'shop-rtw',
      setActiveBranchId: vi.fn(),
      isLoaded: true,
    };

    render(<DesktopTopNav />);

    expect(screen.getByRole('link', { name: /Add Stock/i }).getAttribute('href')).toBe('/stock?action=add');
    expect(screen.getByRole('link', { name: 'Stock & POS' })).toBeTruthy();
  });

  it('Loading State: shows shimmer skeleton instead of "My Workshop" while shop data is loading', () => {
    mockDataState = {
      currentShop: null,
      shops: [],
      activeBranchId: null,
      setActiveBranchId: vi.fn(),
      isLoaded: false,
    };

    render(<DesktopTopNav />);

    expect(screen.queryByText('My Workshop')).toBeNull();
    expect(screen.getByRole('status', { name: /Loading workshop/i })).toBeTruthy();
  });
});
