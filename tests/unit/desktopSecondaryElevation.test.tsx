/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const mockPush = vi.fn();
const mockBack = vi.fn();
const mockShowToast = vi.fn();
const mockUpdateInventoryItem = vi.fn();
const mockUpdateCustomerProfile = vi.fn();

let mockIsDesktop = true;
let mockSubscriptionPlan: 'free' | 'pro' | 'business' = 'pro';
let mockInventory = [
  {
    id: 'inv-1',
    shopId: 'shop-1',
    itemName: 'Navy Cashmere Bolt',
    quantity: 2,
    unit: 'yards',
    lowStockThreshold: 5,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack, replace: vi.fn() }),
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    currentShop: {
      id: 'shop-1',
      name: 'Baan Fashion House',
      isPrimary: true,
      currency: 'NGN',
      subscriptionStatus: mockSubscriptionPlan === 'free' ? 'free' : 'active',
      subscriptionPlan: mockSubscriptionPlan,
    },
    shops: [
      {
        id: 'shop-1',
        name: 'Baan Fashion House',
        isPrimary: true,
        currency: 'NGN',
        subscriptionStatus: mockSubscriptionPlan === 'free' ? 'free' : 'active',
        subscriptionPlan: mockSubscriptionPlan,
      },
    ],
    customers: [
      {
        id: 'cust-1',
        shopId: 'shop-1',
        fullName: 'Emeka Okafor',
        whatsappNumber: '+2348012345678',
        gender: 'male',
        createdAt: '2026-01-01T00:00:00Z',
      },
    ],
    inventory: mockInventory,
    isLoaded: true,
    updateInventoryItem: (...args: unknown[]) => mockUpdateInventoryItem(...args),
    updateCustomerProfile: (...args: unknown[]) => mockUpdateCustomerProfile(...args),
  }),
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/lib/hooks/useIsDesktop', () => ({
  useIsDesktop: () => mockIsDesktop,
}));

vi.mock('@/components/layout/PageLayout/PageLayout', () => ({
  default: ({
    width,
    header,
    children,
  }: {
    width?: string;
    header?: React.ReactNode;
    children: React.ReactNode;
  }) => (
    <div data-testid="page-layout" data-width={width || 'default'}>
      {header}
      {children}
    </div>
  ),
}));

vi.mock('@/components/layout/TopBar/TopBar', () => ({
  default: ({ title }: { title: string }) => <header data-testid="mobile-topbar">{title}</header>,
}));

vi.mock('@/components/layout/NotificationBell/NotificationBell', () => ({
  default: () => null,
}));

vi.mock('@/components/ui/BottomSheet/BottomSheet', () => ({
  default: ({ isOpen, title, children }: { isOpen: boolean; title?: string; children: React.ReactNode }) =>
    isOpen ? (
      <div data-testid="bottom-sheet">
        <h2>{title}</h2>
        {children}
      </div>
    ) : null,
}));

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span>{name}</span>,
}));

vi.mock('@/components/ui/WhatsappIcon/WhatsappIcon', () => ({
  default: () => <span>wa</span>,
}));

vi.mock('@/app/(app)/inventory/_components/InventoryDetailSheet', () => ({
  default: ({ isOpen }: { isOpen?: boolean }) => (isOpen ? <div data-testid="inventory-sheet" /> : null),
}));

import WorkshopNotesPage from '@/app/(app)/notes/page';
import QuoteEstimatorPage from '@/app/(app)/quotes/page';
import InventoryPage from '@/app/(app)/inventory/page';

describe('Desktop Secondary Modules Elevation (/notes, /quotes, /inventory)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockIsDesktop = true;
    mockSubscriptionPlan = 'pro';
    mockInventory = [
      {
        id: 'inv-1',
        shopId: 'shop-1',
        itemName: 'Navy Cashmere Bolt',
        quantity: 2,
        unit: 'yards',
        lowStockThreshold: 5,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ];
  });

  afterEach(() => {
    cleanup();
  });

  it('Rich State (Desktop): /notes renders full-width header, quick-add preset rail, and adds a preset note cleanly', () => {
    render(<WorkshopNotesPage />);

    expect(screen.getByTestId('page-layout').getAttribute('data-width')).toBe('full');
    expect(screen.getByRole('heading', { name: 'Workshop Notes' })).toBeTruthy();
    expect(screen.getByText('Quick-Add Workshop Presets')).toBeTruthy();

    fireEvent.click(screen.getByText('5 cones matching thread (Black & Navy)'));
    expect(mockShowToast).toHaveBeenCalledWith('Added preset to workshop notes', 'success');
  });

  it('Rich State (Desktop): /quotes renders executive header and converts estimate to order', () => {
    render(<QuoteEstimatorPage />);

    expect(screen.getByRole('heading', { name: 'Quick Quote Estimator' })).toBeTruthy();
    expect(screen.queryByTestId('mobile-topbar')).toBeNull();

    fireEvent.click(screen.getAllByRole('button', { name: /Convert to Order/i })[0]);
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('/orders/new?'));
  });

  it('Rich & Sparse State (Desktop vs Mobile): /inventory renders full-width stockroom header with low-stock alert and opens Add Material sheet', () => {
    const { unmount } = render(<InventoryPage />);
    expect(screen.getByTestId('page-layout').getAttribute('data-width')).toBe('full');
    expect(screen.getByRole('heading', { name: 'Materials Stockroom' })).toBeTruthy();
    expect(screen.getByText('1 Low Stock')).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: /Add Material/i })[0]);
    expect(screen.getByTestId('inventory-sheet')).toBeTruthy();
    unmount();

    // Mobile + empty inventory fallback
    mockIsDesktop = false;
    mockInventory = [];
    render(<InventoryPage />);
    expect(screen.getByTestId('mobile-topbar')).toBeTruthy();
  });
});
