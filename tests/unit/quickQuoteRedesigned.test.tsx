import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ToastProvider } from '@/contexts/ToastContext';
import QuoteEstimatorPage from '@/app/(app)/quotes/page';
import type { Customer, Shop } from '@/lib/types';

const mockPush = vi.fn();
const mockBack = vi.fn();
const mockUpdateCustomerProfile = vi.fn().mockResolvedValue(undefined);

let mockShopState: Shop | null = null;
let mockCustomersState: Customer[] = [];

vi.mock('server-only', () => ({}));

vi.mock('@/components/layout/TopBar/TopBar', () => ({
  default: ({ title }: { title: string }) => <header>{title}</header>,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack, replace: vi.fn() }),
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    currentShop: mockShopState,
    customers: mockCustomersState,
    updateCustomerProfile: mockUpdateCustomerProfile,
  }),
}));

describe('Quick Quote Redesigned Component Mount Suite (Rich, Sparse, Edge-Case)', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockBack.mockReset();
    mockUpdateCustomerProfile.mockReset();
    mockUpdateCustomerProfile.mockResolvedValue(undefined);
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('mounts cleanly with Rich shop & customer data and recalculates live estimate interactively', () => {
    mockShopState = {
      id: 'shop-1',
      slug: 'crown-tailors',
      name: 'Crown Tailors',
      currency: 'NGN',
      ownerUid: 'owner-1',
      orgId: 'org-1',
      isPrimary: true,
      portfolioTemplate: 'editorial',
      portfolioAccent: 'sand',
      defaultTrackingLinkEnabled: true,
      subscriptionStatus: 'active',
      createdAt: '2026-01-01T00:00:00Z',
    };
    mockCustomersState = [
      {
        id: 'cust-1',
        shopId: 'shop-1',
        fullName: 'Chief Adeleke Babatunde',
        whatsappNumber: '+2348031234567',
        gender: 'male',
        createdAt: '2026-01-01T00:00:00Z',
      },
    ];

    render(
      <ToastProvider>
        <QuoteEstimatorPage />
      </ToastProvider>
    );

    // Default Senator Suit: 22,000 * 1.50 = 33,000
    expect(screen.getAllByText(/₦33,000/).length).toBeGreaterThan(0);

    // Switch to Ladies -> Royal Silk Boubou (28,000 * 1.50 = 42,000)
    fireEvent.click(screen.getByRole('tab', { name: 'Ladies' }));
    expect(screen.getAllByText(/₦42,000/).length).toBeGreaterThan(0);

    // Switch markup to +100% -> 28,000 * 2 = 56,000
    fireEvent.click(screen.getByRole('button', { name: '+100%' }));
    expect(screen.getAllByText(/₦56,000/).length).toBeGreaterThan(0);

    // Open collapsible deposit & delivery accordion
    fireEvent.click(screen.getByRole('button', { name: /Deposit \(70%\) & Delivery/i }));
    fireEvent.click(screen.getByRole('button', { name: '50%' }));
    expect(screen.getAllByText(/Deposit \(50%\)/i).length).toBeGreaterThan(0);

    // Select saved client via search
    const searchInput = screen.getByPlaceholderText(/Search saved client/i);
    fireEvent.change(searchInput, { target: { value: 'Adeleke' } });
    fireEvent.click(screen.getByText('Chief Adeleke Babatunde'));
    expect(screen.getAllByText('+2348031234567').length).toBeGreaterThan(0);

    // Convert to order routes to /orders/new with customer & price params
    const convertButtons = screen.getAllByRole('button', { name: /Convert to Order/i });
    fireEvent.click(convertButtons[0]);
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush.mock.calls[0][0]).toContain('/orders/new?');
    expect(mockPush.mock.calls[0][0]).toContain('customer=cust-1');
    expect(mockPush.mock.calls[0][0]).toContain('price=56000');
  });

  it('mounts cleanly with Sparse data (null shop, empty customers) and reveals walk-in inputs only on toggle', () => {
    mockShopState = null;
    mockCustomersState = [];

    render(
      <ToastProvider>
        <QuoteEstimatorPage />
      </ToastProvider>
    );

    // Walk-in fields should be hidden by default to keep UI uncluttered
    expect(screen.queryByPlaceholderText(/Walk-in client name/i)).toBeNull();

    // Clicking "+ Walk-in client" reveals them
    fireEvent.click(screen.getByRole('button', { name: /\+ Walk-in client/i }));
    expect(screen.getByPlaceholderText(/Walk-in client name/i)).toBeTruthy();
    expect(screen.getByPlaceholderText(/WhatsApp phone number/i)).toBeTruthy();
  });

  it('handles Edge-Case / corrupted inputs (zero/invalid yards & negative-like input) without crashing', () => {
    mockShopState = null;
    mockCustomersState = [];

    render(
      <ToastProvider>
        <QuoteEstimatorPage />
      </ToastProvider>
    );

    const yardsInput = screen.getByLabelText('Yards');
    fireEvent.change(yardsInput, { target: { value: '' } });

    fireEvent.click(screen.getByRole('button', { name: /Client brings cloth/i }));
    expect(screen.queryByLabelText('Yards')).toBeNull();

    // Reset button restores clean defaults
    fireEvent.click(screen.getByRole('button', { name: /Reset quotation inputs/i }));
    expect(screen.getAllByText(/₦33,000/).length).toBeGreaterThan(0);
  });
});

