/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import type { Customer, Order } from '@/lib/types';
import { computeShopHealth, hasEnoughShopHealthData } from '@/lib/shopHealth';

const mockPush = vi.fn();
let mockIsOwner = true;
let mockIsDesktop = true;
let mockOrders: Order[] = [];
let mockCustomers: Customer[] = [];

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => '/dashboard',
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: {
      uid: mockIsOwner ? 'owner-1' : 'staff-1',
      name: mockIsOwner ? 'Master Tailor' : 'Tunde Tailor',
      role: mockIsOwner ? 'OrgAdmin' : 'Staff',
      email: 'owner@gmail.com',
    },
    isOwner: mockIsOwner,
    loading: false,
  }),
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    currentShop: {
      id: 'shop-1',
      name: 'Baan Bespoke',
      currency: 'NGN',
      businessMode: 'bespoke',
    },
    orders: mockOrders,
    customers: mockCustomers,
    isLoaded: true,
  }),
}));

vi.mock('@/lib/hooks/useIsDesktop', () => ({
  useIsDesktop: () => mockIsDesktop,
}));

vi.mock('@/components/layout/PageLayout/PageLayout', () => ({
  default: ({ header, children }: { header?: React.ReactNode; children: React.ReactNode }) => (
    <div>
      {header}
      {children}
    </div>
  ),
}));

vi.mock('@/components/layout/TopBar/TopBar', () => ({
  default: ({ title }: { title: string }) => <header>{title}</header>,
}));

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span>{name}</span>,
}));

import ShopHealthPage from '@/app/(app)/health/page';
import BottomNav from '@/components/layout/BottomNav/BottomNav';

const NOW_MS = Date.parse('2026-06-15T12:00:00Z');

function makeCustomers(): Customer[] {
  return [
    {
      id: 'c1',
      shopId: 'shop-1',
      fullName: 'Chief Emeka',
      whatsappNumber: '+2348011111111',
      gender: 'male',
      createdAt: '2026-01-01T10:00:00Z',
    },
    {
      id: 'c2',
      shopId: 'shop-1',
      fullName: 'Amaka Obi',
      whatsappNumber: '+2348022222222',
      gender: 'female',
      createdAt: '2026-01-05T10:00:00Z',
    },
    {
      id: 'c3',
      shopId: 'shop-1',
      fullName: 'Tunde Bello',
      whatsappNumber: '+2348033333333',
      gender: 'male',
      createdAt: '2026-01-10T10:00:00Z',
    },
  ];
}

function makeRichOrders(): Order[] {
  return [
    // Ghost client 1 (80 days quiet, delivered unpaid ₦40,000, rework loop)
    {
      id: 'o1',
      shopId: 'shop-1',
      customerId: 'c1',
      customerName: 'Chief Emeka',
      orderDetails: 'Agbada 3-Piece',
      totalBill: 100000,
      depositPaid: 60000,
      status: 'Delivered',
      priority: 'normal',
      createdAt: '2026-03-10T10:00:00Z',
      updatedAt: '2026-03-25T10:00:00Z',
      dueDate: '2026-03-26T10:00:00Z',
      statusHistory: [
        { from: null, to: 'Documented', changedBy: 'owner-1', changedByName: 'Master Tailor', timestamp: '2026-03-10T10:00:00Z' },
        { from: 'Documented', to: 'Sewing', changedBy: 'owner-1', changedByName: 'Master Tailor', timestamp: '2026-03-12T10:00:00Z' },
        { from: 'Sewing', to: 'Ready', changedBy: 'owner-1', changedByName: 'Master Tailor', timestamp: '2026-03-20T10:00:00Z' },
        { from: 'Ready', to: 'Sewing', changedBy: 'owner-1', changedByName: 'Master Tailor', timestamp: '2026-03-21T10:00:00Z' },
        { from: 'Sewing', to: 'Delivered', changedBy: 'owner-1', changedByName: 'Master Tailor', timestamp: '2026-03-25T10:00:00Z' },
      ],
    },
    // Ghost client 2 (75 days quiet, delivered paid)
    {
      id: 'o2',
      shopId: 'shop-1',
      customerId: 'c2',
      customerName: 'Amaka Obi',
      orderDetails: 'Silk Boubou',
      totalBill: 80000,
      depositPaid: 80000,
      status: 'Delivered',
      priority: 'normal',
      createdAt: '2026-03-15T10:00:00Z',
      updatedAt: '2026-03-30T10:00:00Z',
      dueDate: '2026-04-01T10:00:00Z',
      statusHistory: [
        { from: null, to: 'Documented', changedBy: 'owner-1', changedByName: 'Master Tailor', timestamp: '2026-03-15T10:00:00Z' },
        { from: 'Documented', to: 'Sewing', changedBy: 'owner-1', changedByName: 'Master Tailor', timestamp: '2026-03-17T10:00:00Z' },
        { from: 'Sewing', to: 'Delivered', changedBy: 'owner-1', changedByName: 'Master Tailor', timestamp: '2026-03-30T10:00:00Z' },
      ],
    },
    // Active overdue order in Sewing (low deposit 20%)
    {
      id: 'o3',
      shopId: 'shop-1',
      customerId: 'c3',
      customerName: 'Tunde Bello',
      orderDetails: 'Senator Suit',
      totalBill: 50000,
      depositPaid: 10000,
      status: 'Sewing',
      priority: 'urgent',
      createdAt: '2026-06-01T10:00:00Z',
      updatedAt: '2026-06-05T10:00:00Z',
      dueDate: '2026-06-10T10:00:00Z',
      statusHistory: [
        { from: null, to: 'Documented', changedBy: 'owner-1', changedByName: 'Master Tailor', timestamp: '2026-06-01T10:00:00Z' },
        { from: 'Documented', to: 'Cutting', changedBy: 'owner-1', changedByName: 'Master Tailor', timestamp: '2026-06-02T10:00:00Z' },
        { from: 'Cutting', to: 'Sewing', changedBy: 'owner-1', changedByName: 'Master Tailor', timestamp: '2026-06-03T10:00:00Z' },
      ],
    },
    {
      id: 'o4',
      shopId: 'shop-1',
      customerId: 'c3',
      customerName: 'Tunde Bello',
      orderDetails: 'Kaftan',
      totalBill: 40000,
      depositPaid: 15000,
      status: 'Cutting',
      priority: 'normal',
      createdAt: '2026-06-10T10:00:00Z',
      updatedAt: '2026-06-11T10:00:00Z',
      dueDate: '2026-06-22T10:00:00Z',
      statusHistory: [
        { from: null, to: 'Documented', changedBy: 'owner-1', changedByName: 'Master Tailor', timestamp: '2026-06-10T10:00:00Z' },
        { from: 'Documented', to: 'Cutting', changedBy: 'owner-1', changedByName: 'Master Tailor', timestamp: '2026-06-11T10:00:00Z' },
      ],
    },
    {
      id: 'o5',
      shopId: 'shop-1',
      customerId: 'c3',
      customerName: 'Tunde Bello',
      orderDetails: 'Safari Suit',
      totalBill: 60000,
      depositPaid: 20000,
      status: 'Ready',
      priority: 'normal',
      createdAt: '2026-06-01T10:00:00Z',
      updatedAt: '2026-06-08T10:00:00Z',
      dueDate: '2026-06-20T10:00:00Z',
      statusHistory: [
        { from: null, to: 'Documented', changedBy: 'owner-1', changedByName: 'Master Tailor', timestamp: '2026-06-01T10:00:00Z' },
        { from: 'Documented', to: 'Ready', changedBy: 'owner-1', changedByName: 'Master Tailor', timestamp: '2026-06-08T10:00:00Z' },
      ],
    },
  ];
}

describe('Shop Health Engine, Page & Conditional 5th BottomNav Tab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsOwner = true;
    mockIsDesktop = true;
    mockCustomers = makeCustomers();
    mockOrders = makeRichOrders();
  });

  afterEach(() => {
    cleanup();
  });

  it('Rich Data: computes ghost clients, deposit discipline, rework accuracy, and Sewing bottleneck accurately', () => {
    const report = computeShopHealth(mockOrders, mockCustomers, NOW_MS);

    expect(report.unlocked).toBe(true);
    expect(report.ghostClients.candidates).toHaveLength(2);
    expect(report.ghostClients.totalAtRiskRevenue).toBe(180000);
    expect(report.depositDiscipline.deliveredUnpaidCount).toBe(1);
    expect(report.depositDiscipline.deliveredUnpaidAmount).toBe(40000);
    expect(report.fitAccuracy.evaluatedCount).toBe(3);
    expect(report.fitAccuracy.reworkCount).toBe(1);
    expect(report.stageVelocity.overdueCount).toBe(1);
    expect(report.stageVelocity.bottleneckStage?.stage).toBe('Sewing');
    expect(report.topDrag).toBeDefined();
  });

  it('Rich UI State: /health renders score, top drag, ghost clients with WhatsApp Check-In links, and routes cleanly', () => {
    render(<ShopHealthPage />);

    expect(screen.getByTestId('shop-health-score-card')).toBeTruthy();
    expect(screen.getByTestId('shop-health-top-drag')).toBeTruthy();
    expect(screen.getByText('Chief Emeka')).toBeTruthy();
    expect(screen.getByText('Amaka Obi')).toBeTruthy();

    const checkInLinks = screen.getAllByRole('link', { name: /Check In/i });
    expect(checkInLinks.length).toBe(2);
    expect(checkInLinks[0].getAttribute('href')).toContain('wa.me');

    fireEvent.click(screen.getByRole('button', { name: /Open Collections/i }));
    expect(mockPush).toHaveBeenCalledWith('/collections');
  });

  it('Sparse & Locked State: hides 5th BottomNav tab below threshold and shows progress gate on /health', () => {
    mockOrders = makeRichOrders().slice(0, 2);
    mockCustomers = makeCustomers().slice(0, 2);
    expect(hasEnoughShopHealthData(mockOrders, mockCustomers)).toBe(false);

    const { unmount } = render(<BottomNav />);
    expect(screen.queryByRole('link', { name: 'Shop Health' })).toBeNull();
    unmount();

    render(<ShopHealthPage />);
    expect(screen.getByTestId('shop-health-locked')).toBeTruthy();
    expect(screen.getByText('2 / 5')).toBeTruthy();
    expect(screen.getByText('2 / 3')).toBeTruthy();
  });

  it('Conditional 5th BottomNav Tab: shows Shop Health for Owner once unlocked, and hides it for non-owner Staff', () => {
    const { unmount } = render(<BottomNav />);
    expect(screen.getByRole('link', { name: 'Shop Health' })).toBeTruthy();
    unmount();

    mockIsOwner = false;
    render(<BottomNav />);
    expect(screen.queryByRole('link', { name: 'Shop Health' })).toBeNull();
  });

  it('Edge-Case / Corrupted Data: handles malformed dates, NaN totals, and missing history without crashing', () => {
    const corruptedOrders: Order[] = [
      {
        id: 'bad-1',
        shopId: 'shop-1',
        customerId: 'c1',
        orderDetails: 'Broken record',
        totalBill: Number.NaN,
        depositPaid: -500,
        status: 'Sewing',
        priority: 'normal',
        createdAt: 'invalid-date',
        updatedAt: 'invalid-date',
        dueDate: 'not-a-date',
        statusHistory: [],
      },
    ];
    const report = computeShopHealth(corruptedOrders, makeCustomers(), NOW_MS);
    expect(Number.isFinite(report.score)).toBe(true);
    expect(report.unlocked).toBe(false);
  });
});

