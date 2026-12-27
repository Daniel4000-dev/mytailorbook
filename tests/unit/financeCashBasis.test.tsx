/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import {
  computeOrderCashCollectedInRange,
  computeReceivablesSummary,
  getCalendarMonthBounds,
} from '@/lib/finance';

const mockPush = vi.fn();
const mockBack = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => '/reports',
}));

vi.mock('@/lib/hooks/useIsDesktop', () => ({
  useIsDesktop: () => false,
}));

const mockGetFinancialReport = vi.fn();
vi.mock('@/app/actions', () => ({
  getFinancialReport: (...args: unknown[]) => mockGetFinancialReport(...args),
}));

let mockOrders: any[] = [];
let mockShop: any = {
  id: 'shop-1',
  name: 'Baan Fashion',
  currency: 'NGN',
  businessMode: 'bespoke',
  subscriptionStatus: 'active',
  subscriptionPlan: 'pro',
};
let mockUser: any = { uid: 'owner-1', name: 'Daniel', role: 'OrgAdmin' };

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    currentShop: mockShop,
    orders: mockOrders,
  }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    isOwner: true,
  }),
}));

vi.mock('@/components/layout/PageLayout/PageLayout', () => ({
  default: ({ children, header }: { children: React.ReactNode; header?: React.ReactNode }) => (
    <div>
      {header}
      {children}
    </div>
  ),
}));

vi.mock('@/components/layout/TopBar/TopBar', () => ({
  default: ({ title }: { title: string }) => <h1>{title}</h1>,
}));

import ReportsPage from '@/app/(app)/reports/page';

describe('Cash-Basis Tailoring Finance Engine (lib/finance.ts)', () => {
  it('splits cross-month deposit (Nov) and pickup balance (Dec) accurately into their exact payment months', () => {
    const nov = getCalendarMonthBounds(2026, 10); // Nov 2026
    const dec = getCalendarMonthBounds(2026, 11); // Dec 2026

    const order = {
      id: 'ord-agbada',
      totalBill: 150000,
      depositPaid: 150000,
      status: 'Delivered',
      createdAt: '2026-11-28T10:00:00.000Z',
      payments: [
        { amount: 70000, timestamp: '2026-11-28T10:00:00.000Z' },
        { amount: 80000, timestamp: '2026-12-06T14:30:00.000Z' },
      ],
    };

    expect(computeOrderCashCollectedInRange(order, order.payments, nov.fromMs, nov.toMs)).toBe(70000);
    expect(computeOrderCashCollectedInRange(order, order.payments, dec.fromMs, dec.toMs)).toBe(80000);
  });

  it('handles hybrid legacy orders (unlogged Nov deposit + logged Dec balance) without double-counting', () => {
    const nov = getCalendarMonthBounds(2026, 10);
    const dec = getCalendarMonthBounds(2026, 11);

    const legacyHybridOrder = {
      id: 'ord-hybrid',
      totalBill: 100000,
      depositPaid: 100000, // 40k old unlogged deposit + 60k logged payment in Dec
      status: 'Delivered',
      createdAt: '2026-11-20T09:00:00.000Z',
      payments: [{ amount: 60000, timestamp: '2026-12-03T12:00:00.000Z' }],
    };

    expect(computeOrderCashCollectedInRange(legacyHybridOrder, legacyHybridOrder.payments, nov.fromMs, nov.toMs)).toBe(40000);
    expect(computeOrderCashCollectedInRange(legacyHybridOrder, legacyHybridOrder.payments, dec.fromMs, dec.toMs)).toBe(60000);
  });

  it('never drops Delivered-on-credit debt from receivables and separates deliveredDebt from inProgressBalances', () => {
    const summary = computeReceivablesSummary([
      { totalBill: 100000, depositPaid: 60000, status: 'Delivered' }, // 40k delivered debt
      { totalBill: 80000, depositPaid: 30000, status: 'Sewing' }, // 50k in progress
      { totalBill: 50000, depositPaid: 50000, status: 'Delivered' }, // fully paid
    ]);

    expect(summary.totalOutstanding).toBe(90000);
    expect(summary.deliveredDebt).toBe(40000);
    expect(summary.inProgressBalances).toBe(50000);
    expect(summary.debtorsCount).toBe(2);
  });
});

describe('ReportsPage Component Mount & Integration Tests (Cash-Basis + Month Switcher)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockShop = {
      id: 'shop-1',
      name: 'Baan Fashion',
      currency: 'NGN',
      businessMode: 'bespoke',
      subscriptionStatus: 'active',
      subscriptionPlan: 'pro',
    };
    mockUser = { uid: 'owner-1', name: 'Daniel', role: 'OrgAdmin' };
    mockOrders = [];
  });

  afterEach(() => {
    cleanup();
  });

  it('Rich Data State: renders cash-basis totals, delivered debt subtitle, and steps to previous month', async () => {
    mockGetFinancialReport.mockResolvedValue({
      data: {
        branches: [],
        totals: {
          collected: 320000,
          outstanding: 115000,
          deliveredDebt: 45000,
          inProgressBalances: 70000,
          revenueWithCostData: 200000,
          costTotal: 80000,
          marginTotal: 120000,
          ordersWithCostCount: 4,
          totalExpenses: 80000,
          netProfit: 240000,
          expenseBreakdown: [
            { label: 'Materials', value: 50000 },
            { label: 'Labor', value: 30000 },
          ],
          trendData: [
            { label: 'Nov', revenue: 210000, expenses: 65000 },
            { label: 'Dec', revenue: 320000, expenses: 80000 },
          ],
          bespokeRevenue: 350000,
          bespokeCollected: 320000,
          bespokeOutstanding: 115000,
          bespokeOrdersCount: 6,
          showroomRevenue: 0,
          showroomCollected: 0,
          showroomUnitsSold: 0,
          showroomOrdersCount: 0,
        },
      },
    });

    render(<ReportsPage />);

    await waitFor(() => {
      expect(mockGetFinancialReport).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Money Outside')).toBeDefined();
      expect(screen.getByText(/delivered debt/i)).toBeDefined();
    });

    // Click Previous month button and verify getFinancialReport is re-queried with earlier [fromIso, toIso)
    const prevBtn = screen.getByLabelText('Previous month');
    fireEvent.click(prevBtn);

    await waitFor(() => {
      expect(mockGetFinancialReport).toHaveBeenCalledTimes(2);
    });
    const [prevFrom, prevTo] = mockGetFinancialReport.mock.calls[1];
    expect(typeof prevFrom).toBe('string');
    expect(typeof prevTo).toBe('string');
    expect(new Date(prevFrom).getTime()).toBeLessThan(new Date(prevTo).getTime());
  });

  it('Sparse / Minimal Data State: renders cleanly with zero orders and zero expenses', async () => {
    mockGetFinancialReport.mockResolvedValue({ data: { branches: [], totals: null } });
    mockOrders = [];

    render(<ReportsPage />);

    await waitFor(() => {
      expect(mockGetFinancialReport).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText('Money Outside')).toBeDefined();
    expect(screen.getByText('All open balances')).toBeDefined();
  });

  it('Edge-Case State: falls back safely when server report errors and still preserves delivered-on-credit debt', async () => {
    mockGetFinancialReport.mockRejectedValue(new Error('Network offline'));
    mockOrders = [
      {
        id: 'ord-delivered-debt',
        totalBill: 90000,
        depositPaid: 50000,
        status: 'Delivered',
        createdAt: new Date().toISOString(),
      },
    ];

    render(<ReportsPage />);

    await waitFor(() => {
      expect(mockGetFinancialReport).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText(/delivered debt/i)).toBeDefined();
  });
});

