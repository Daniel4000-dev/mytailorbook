/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import type { Customer, Order, User } from '@/lib/types';

const mockPush = vi.fn();
const mockBack = vi.fn();
const mockAddOrderBatch = vi.fn().mockResolvedValue(['ord-new-1']);
const mockShowToast = vi.fn();
let mockSearchParams = new URLSearchParams();

vi.mock('server-only', () => ({}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    back: mockBack,
    prefetch: vi.fn(),
  }),
  useSearchParams: () => mockSearchParams,
  usePathname: () => '/orders/new',
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'owner-1', name: 'Chief Tailor', role: 'OrgAdmin', shopId: 'shop-1' },
    isOwner: true,
    loading: false,
  }),
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/hooks/useVoiceTape', () => ({
  useVoiceTape: () => ({
    isListening: false,
    transcript: '',
    supported: false,
    startListening: vi.fn(),
    stopListening: vi.fn(),
  }),
}));

vi.mock('@/components/orders/VoiceTapeHUD/VoiceTapeHUD', () => ({
  default: () => null,
}));

vi.mock('@/components/settings/UpgradeModal/UpgradeModal', () => ({
  default: () => null,
}));

vi.mock('@/app/actions/payments', () => ({
  confirmSubscriptionPayment: vi.fn(),
  confirmFreeTrial: vi.fn(),
}));

let mockDataState: {
  customers: Customer[];
  orders: Order[];
  staffMembers: User[];
  currentShop: {
    id: string;
    name: string;
    currency?: string;
    businessMode?: 'bespoke' | 'rtw' | 'hybrid';
    dailyCapacity?: number;
  } | null;
  addOrderBatch: typeof mockAddOrderBatch;
  addCustomer: ReturnType<typeof vi.fn>;
  updateCustomerStyleProfile: ReturnType<typeof vi.fn>;
  updateCustomerMeasurements: ReturnType<typeof vi.fn>;
  updateCustomerProfile: ReturnType<typeof vi.fn>;
  isLoaded: boolean;
  refreshShop: ReturnType<typeof vi.fn>;
};

vi.mock('@/contexts/DataContext', () => ({
  useData: () => mockDataState,
}));

import NewOrderPage from '@/app/(app)/orders/new/page';

const richCustomers: Customer[] = [
  {
    id: 'cust-1',
    shopId: 'shop-1',
    fullName: 'Chinedu Okafor',
    whatsappNumber: '2348031234567',
    gender: 'male',
    measurements: { chest: 42, waist: 36, shoulder: 18 },
    createdAt: '2026-06-01T10:00:00Z',
  } as Customer,
  {
    id: 'cust-2',
    shopId: 'shop-1',
    fullName: 'Amaka Bello',
    whatsappNumber: '2348097654321',
    gender: 'female',
    measurements: { bust: 38, waist: 30, hips: 42 },
    createdAt: '2026-06-05T10:00:00Z',
  } as Customer,
];

const richOrders: Order[] = [
  {
    id: 'ord-prev-1',
    shopId: 'shop-1',
    customerId: 'cust-1',
    customerName: 'Chinedu Okafor',
    styleName: 'Senator',
    orderDetails: 'Navy cashmere 2-piece',
    status: 'Delivered',
    priority: 'normal',
    totalBill: 95000,
    depositPaid: 95000,
    measurements: { chest: 43, waist: 37, trouserLength: 42 },
    materialSuppliedBy: 'shop',
    createdAt: '2026-10-01T10:00:00Z',
    updatedAt: '2026-10-15T10:00:00Z',
  } as Order,
];

const richStaff: User[] = [
  { uid: 'staff-1', name: 'Tunde Cutter', role: 'Staff', shopId: 'shop-1', email: 'tunde@shop.test' } as User,
];

describe('NewOrderPage — Desktop 2-Column Workspace & Option C Sticky Summary Rail', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockBack.mockReset();
    mockAddOrderBatch.mockClear();
    mockShowToast.mockClear();
    mockSearchParams = new URLSearchParams();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders desktop header, sticky live summary rail with section jumps, and updates totals live (Rich state)', () => {
    mockDataState = {
      customers: richCustomers,
      orders: richOrders,
      staffMembers: richStaff,
      currentShop: { id: 'shop-1', name: 'Crown Stitches', currency: 'NGN', businessMode: 'bespoke', dailyCapacity: 5 },
      addOrderBatch: mockAddOrderBatch,
      addCustomer: vi.fn(),
      updateCustomerStyleProfile: vi.fn().mockResolvedValue(undefined),
      updateCustomerMeasurements: vi.fn().mockResolvedValue(undefined),
      updateCustomerProfile: vi.fn().mockResolvedValue(undefined),
      isLoaded: true,
      refreshShop: vi.fn(),
    };

    render(<NewOrderPage />);

    expect(screen.getAllByRole('heading', { level: 1, name: 'New Order' }).length).toBeGreaterThanOrEqual(1);

    const summaryRail = screen.getByLabelText('Live order summary');
    expect(summaryRail).toBeTruthy();
    expect(within(summaryRail).getByText('Order Summary')).toBeTruthy();
    expect(within(summaryRail).getByText('1 outfit')).toBeTruthy();

    // Select a customer and verify the sticky rail checklist updates immediately
    fireEvent.click(screen.getByText('Chinedu Okafor'));
    expect(within(summaryRail).getByText('Chinedu Okafor')).toBeTruthy();

    // Enter total bill & deposit and verify live balance calculation in the sticky rail
    const billInput = document.getElementById('manual-total-bill') as HTMLInputElement;
    fireEvent.change(billInput, { target: { value: '120000' } });
    const depositInput = document.getElementById('deposit-paid-input') as HTMLInputElement;
    fireEvent.change(depositInput, { target: { value: '50000' } });

    expect(within(summaryRail).getAllByText(/120,000/).length).toBeGreaterThan(0);
    expect(within(summaryRail).getByText(/70,000/)).toBeTruthy();

    // Add a second outfit via the desktop header button
    fireEvent.click(screen.getByRole('button', { name: /Add Outfit/i }));
    expect(within(summaryRail).getByText('2 outfits')).toBeTruthy();

    // Click section-jump buttons safely without throwing
    fireEvent.click(within(summaryRail).getByRole('button', { name: /Pricing/i }));
    fireEvent.click(within(summaryRail).getByRole('button', { name: /Schedule/i }));
  });

  it('auto-prefills client, style, price, and measurements on ?repeatOrder= even in Hybrid mode', () => {
    mockSearchParams = new URLSearchParams('customer=cust-1&repeatOrder=ord-prev-1');
    mockDataState = {
      customers: richCustomers,
      orders: richOrders,
      staffMembers: richStaff,
      currentShop: { id: 'shop-1', name: 'Crown Stitches', currency: 'NGN', businessMode: 'hybrid', dailyCapacity: 5 },
      addOrderBatch: mockAddOrderBatch,
      addCustomer: vi.fn(),
      updateCustomerStyleProfile: vi.fn().mockResolvedValue(undefined),
      updateCustomerMeasurements: vi.fn().mockResolvedValue(undefined),
      updateCustomerProfile: vi.fn().mockResolvedValue(undefined),
      isLoaded: true,
      refreshShop: vi.fn(),
    };

    render(<NewOrderPage />);

    // Skips Hybrid OrderTypeSelector and loads UnifiedNewOrderForm directly
    const summaryRail = screen.getByLabelText('Live order summary');
    expect(within(summaryRail).getByText('Chinedu Okafor')).toBeTruthy();
    expect(within(summaryRail).getByText(/4 measurements/i)).toBeTruthy();
    expect(within(summaryRail).getAllByText(/95,000/).length).toBeGreaterThan(0);
  });

  it('handles sparse/empty shop state and deposit-exceeds-total validation safely (Sparse & Edge-Case)', () => {
    mockDataState = {
      customers: [],
      orders: [],
      staffMembers: [],
      currentShop: null,
      addOrderBatch: mockAddOrderBatch,
      addCustomer: vi.fn(),
      updateCustomerStyleProfile: vi.fn().mockResolvedValue(undefined),
      updateCustomerMeasurements: vi.fn().mockResolvedValue(undefined),
      updateCustomerProfile: vi.fn().mockResolvedValue(undefined),
      isLoaded: true,
      refreshShop: vi.fn(),
    };

    render(<NewOrderPage />);

    const summaryRail = screen.getByLabelText('Live order summary');
    const billInput = document.getElementById('manual-total-bill') as HTMLInputElement;
    const depositInput = document.getElementById('deposit-paid-input') as HTMLInputElement;

    fireEvent.change(billInput, { target: { value: '20000' } });
    fireEvent.change(depositInput, { target: { value: '30000' } });

    expect(within(summaryRail).getByText(/Deposit cannot exceed total bill/i)).toBeTruthy();
    const submitBtn = within(summaryRail).getByRole('button', { name: /Create Order/i }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
  });

  it('renders zero-flash loading skeleton while shop data is loading', () => {
    mockDataState = {
      customers: [],
      orders: [],
      staffMembers: [],
      currentShop: null,
      addOrderBatch: mockAddOrderBatch,
      addCustomer: vi.fn(),
      updateCustomerStyleProfile: vi.fn(),
      updateCustomerMeasurements: vi.fn(),
      updateCustomerProfile: vi.fn(),
      isLoaded: false,
      refreshShop: vi.fn(),
    };

    render(<NewOrderPage />);
    expect(screen.getByTestId('new-order-skeleton')).toBeTruthy();
  });

  it('allows switching to another customer when repeating an order via ?customer=&repeatOrder= without snapping back', () => {
    const clientA: Customer = {
      id: 'cust-a',
      shopId: 'shop-1',
      fullName: 'Alhaji Musa',
      whatsappNumber: '+2348011112222',
      gender: 'male',
      measurements: { chest: 44, waist: 38 },
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const clientB: Customer = {
      id: 'cust-b',
      shopId: 'shop-1',
      fullName: 'Chidi Obi',
      whatsappNumber: '+2348099998888',
      gender: 'male',
      measurements: { chest: 40, waist: 34 },
      createdAt: '2026-02-01T00:00:00.000Z',
    };
    const previousOrder: Order = {
      id: 'ord-repeat-1',
      shopId: 'shop-1',
      customerId: 'cust-a',
      customerName: 'Alhaji Musa',
      styleName: 'Senator',
      orderDetails: 'White cashmere Senator with hidden placket',
      status: 'Delivered',
      priority: 'normal',
      totalBill: 65000,
      depositPaid: 65000,
      measurements: { chest: 44, waist: 38 },
      statusHistory: [],
      createdAt: '2026-03-01T00:00:00.000Z',
      updatedAt: '2026-03-10T00:00:00.000Z',
    };

    mockSearchParams = new URLSearchParams('customer=cust-a&repeatOrder=ord-repeat-1');
    mockDataState = {
      customers: [clientA, clientB],
      orders: [previousOrder],
      staffMembers: [],
      currentShop: {
        id: 'shop-1',
        name: 'Wuse Bespoke',
        slug: 'wuse-bespoke',
        ownerUid: 'owner-1',
        currency: 'NGN',
        isPrimary: true,
        subscriptionStatus: 'active',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      addOrderBatch: mockAddOrderBatch,
      addCustomer: vi.fn(),
      updateCustomerStyleProfile: vi.fn().mockResolvedValue(undefined),
      updateCustomerMeasurements: vi.fn().mockResolvedValue(undefined),
      updateCustomerProfile: vi.fn().mockResolvedValue(undefined),
      isLoaded: true,
      refreshShop: vi.fn(),
    };

    render(<NewOrderPage />);

    // Initially pre-selected Client A
    expect(screen.getAllByText('Alhaji Musa').length).toBeGreaterThan(0);

    // Click "Change" to clear Client A — must NOT snap back to Client A
    const changeBtn = screen.getByRole('button', { name: /Change/i });
    fireEvent.click(changeBtn);

    // Pick Client B from the client list
    const clientBBtn = screen.getByText('Chidi Obi');
    fireEvent.click(clientBBtn);

    const summaryRail = screen.getByLabelText('Live order summary');
    expect(within(summaryRail).getByText('Chidi Obi')).toBeTruthy();
    expect(within(summaryRail).getAllByText(/65,000/).length).toBeGreaterThan(0);
  });
});
