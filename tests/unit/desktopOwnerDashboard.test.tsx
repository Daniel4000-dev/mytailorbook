/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import type { Order, User } from '@/lib/types';

let mockDataState: {
  currentShop: {
    id: string;
    name: string;
    slug?: string;
    currency?: string;
    businessMode?: 'bespoke' | 'rtw' | 'hybrid';
    monthlyRevenueTarget?: number;
  } | null;
  customers: Array<{ id: string; fullName: string }>;
  exceptions: unknown[];
  calendarEvents: unknown[];
  orders: Order[];
  isLoaded: boolean;
};

vi.mock('@/contexts/DataContext', () => ({
  useData: () => mockDataState,
}));

vi.mock('@/lib/hooks/useNotifications', () => ({
  useNotifications: () => ({ notifications: [] }),
}));

vi.mock('@/app/(app)/dashboard/_hooks/useShowroomStockMetrics', () => ({
  useShowroomStockMetrics: () => ({
    totalPieces: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
  }),
}));

vi.mock('@/app/(app)/dashboard/_components/TodayPrioritiesWidget', () => ({
  default: () => <div data-testid="today-priorities-widget">Today Priorities</div>,
}));

vi.mock('@/app/(app)/dashboard/_components/ProfileSetupProgress', () => ({
  default: () => <div data-testid="profile-setup-progress">Setup Progress</div>,
}));

vi.mock('@/app/(app)/dashboard/_components/AtelierFirstWinCard', () => ({
  default: () => <div data-testid="first-win-card">First Win</div>,
}));

import OwnerDashboard from '@/app/(app)/dashboard/_components/desktop/OwnerDashboard';

const richOrders: Order[] = [
  {
    id: 'ord-1',
    shopId: 'shop-1',
    customerId: 'c1',
    customerName: 'Chinedu Okafor',
    styleName: 'Senator',
    orderDetails: 'Navy wool 2-piece',
    status: 'Documented',
    priority: 'rush',
    assignedTo: 'staff-1',
    totalBill: 85000,
    depositPaid: 35000,
    dueDate: '2026-01-01',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as Order,
  {
    id: 'ord-2',
    shopId: 'shop-1',
    customerId: 'c2',
    customerName: 'Amaka Bello',
    styleName: 'Agbada',
    orderDetails: 'Royal gold embroidery',
    status: 'Sewing',
    priority: 'normal',
    totalBill: 150000,
    depositPaid: 150000,
    dueDate: '2027-06-15',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as Order,
];

const richStaff: User[] = [
  {
    uid: 'staff-1',
    name: 'Tunde Cutter',
    email: 'tunde@example.com',
    role: 'Staff',
    craftRole: 'cutter',
    shopId: 'shop-1',
    orgId: 'org-1',
    createdAt: new Date().toISOString(),
  },
];

describe('Desktop OwnerDashboard Executive Redesign Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDataState = {
      currentShop: {
        id: 'shop-1',
        name: 'Baan Fashion House',
        slug: 'baan-fashion-house',
        currency: 'NGN',
        businessMode: 'bespoke',
        monthlyRevenueTarget: 500000,
      },
      customers: [{ id: 'c1', fullName: 'Chinedu Okafor' }],
      exceptions: [],
      calendarEvents: [],
      orders: richOrders,
      isLoaded: true,
    };
  });

  afterEach(() => {
    cleanup();
  });

  it('Rich State: renders Bento Hero, 2x2 KPI cards, Production Pipeline, Upcoming Orders table, and Team Workload', () => {
    const onNavigate = vi.fn();
    render(
      <OwnerDashboard orders={richOrders} staffMembers={richStaff} onNavigate={onNavigate} />
    );

    // Hero & Revenue Target
    expect(screen.getByText('Baan Fashion House')).toBeTruthy();
    expect(screen.getByText('Collected This Month')).toBeTruthy();
    expect(screen.getByText(/Monthly Revenue Target/i)).toBeTruthy();

    // 2x2 KPI cards
    expect(screen.getByText('Balances Owed')).toBeTruthy();
    expect(screen.getByText('Uncut Fabrics')).toBeTruthy();
    expect(screen.getByText('Overdue & Rush')).toBeTruthy();
    expect(screen.getByText('Due Today')).toBeTruthy();

    // Active Orders with inline interactive pipeline filter pills & assigned tailor subtitle
    expect(screen.getByText('Active Orders')).toBeTruthy();
    expect(screen.getByText('Chinedu Okafor')).toBeTruthy();
    expect(screen.getByText(/Senator · Tunde Cutter/i)).toBeTruthy();
    expect(screen.getByText('Amaka Bello')).toBeTruthy();
    expect(screen.getByText('Rush')).toBeTruthy();

    // Filtering by Sewing hides Documented order in place
    fireEvent.click(screen.getByRole('tab', { name: /Sewing/i }));
    expect(screen.queryByText('Chinedu Okafor')).toBeNull();
    expect(screen.getByText('Amaka Bello')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /All/i }));

    // Right rail priorities & full-width team workload strip with Available + Unassigned cues
    expect(screen.getByTestId('today-priorities-widget')).toBeTruthy();
    expect(screen.getByText('Team Workload')).toBeTruthy();
    expect(screen.getByText('Tunde Cutter')).toBeTruthy();
    expect(screen.getByText('Available')).toBeTruthy();
    expect(screen.getByText(/1 unassigned order/i)).toBeTruthy();

    // Clicking a KPI card navigates cleanly
    fireEvent.click(screen.getByRole('button', { name: /Uncut Fabrics/i }));
    expect(onNavigate).toHaveBeenCalledWith('/fabrics');
  });

  it('Sparse State (Day 1): shows First Win launchpad and Set Goal prompt when no orders exist', () => {
    mockDataState.currentShop = {
      id: 'shop-2',
      name: 'New Workshop',
      currency: 'NGN',
      businessMode: 'bespoke',
    };
    mockDataState.orders = [];
    const onNavigate = vi.fn();

    render(<OwnerDashboard orders={[]} staffMembers={[]} onNavigate={onNavigate} />);

    expect(screen.getByTestId('first-win-card')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Set Goal' })).toBeTruthy();
    expect(screen.queryByText('Active Orders')).toBeNull();
  });

  it('Edge-Case State: handles missing shop fields, invalid due dates, and privacy toggle safely', () => {
    const edgeOrders: Order[] = [
      {
        id: 'ord-edge',
        shopId: 'shop-1',
        customerId: 'c-edge',
        customerName: '',
        styleName: '',
        orderDetails: '',
        status: 'Ready',
        priority: 'normal',
        totalBill: 0,
        depositPaid: 0,
        dueDate: 'not-a-date',
        createdAt: '',
        updatedAt: '',
      } as Order,
    ];
    mockDataState.currentShop = null;
    mockDataState.orders = edgeOrders;

    render(<OwnerDashboard orders={edgeOrders} staffMembers={[]} onNavigate={vi.fn()} />);

    expect(screen.getByText('Walk-in Client')).toBeTruthy();
    expect(screen.getByText('No date')).toBeTruthy();

    const privacyBtn = screen.getByRole('button', { name: /Hide Balance|Show Balance/i });
    fireEvent.click(privacyBtn);
    expect(screen.getAllByText('******').length).toBeGreaterThanOrEqual(2);
  });
});

