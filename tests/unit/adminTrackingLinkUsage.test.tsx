// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('server-only', () => ({}));

const mockGetOrganizationDetail = vi.fn();
vi.mock('@/lib/admin/queries', async () => {
  const actual = await vi.importActual<typeof import('@/lib/admin/queries')>('@/lib/admin/queries');
  return {
    ...actual,
    getOrganizationDetail: (...args: unknown[]) => mockGetOrganizationDetail(...args),
  };
});

vi.mock('@/app/(admin)/admin/organizations/[id]/ShopControlsCard', () => ({
  default: () => <div data-testid="shop-controls" />,
}));
vi.mock('@/app/(admin)/admin/organizations/[id]/ShopStaffDashboard', () => ({
  default: () => <div data-testid="shop-staff-dashboard" />,
}));

import { extractTrackingLinkView } from '@/lib/admin/queries';
import OrganizationDetailPage from '@/app/(admin)/admin/organizations/[id]/page';

describe('Admin Client Tracking Link Usage Telemetry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('extractTrackingLinkView handles Rich, Legacy/Sparse, and Edge-Case metadata safely', () => {
    expect(
      extractTrackingLinkView({
        clientViewsCount: 5,
        clientViewedAt: '2026-12-20T10:00:00Z',
        clientLastViewedAt: '2026-12-24T12:00:00Z',
      })
    ).toEqual({
      viewsCount: 5,
      firstViewedAt: '2026-12-20T10:00:00Z',
      lastViewedAt: '2026-12-24T12:00:00Z',
    });

    // Legacy row with clientViewedAt but no clientViewsCount defaults to 1
    expect(
      extractTrackingLinkView({
        clientViewedAt: '2026-12-18T08:00:00Z',
      })
    ).toEqual({
      viewsCount: 1,
      firstViewedAt: '2026-12-18T08:00:00Z',
      lastViewedAt: '2026-12-18T08:00:00Z',
    });

    // Edge cases: null, empty, malformed
    expect(extractTrackingLinkView(null)).toEqual({ viewsCount: 0, firstViewedAt: null, lastViewedAt: null });
    expect(extractTrackingLinkView({})).toEqual({ viewsCount: 0, firstViewedAt: null, lastViewedAt: null });
    expect(extractTrackingLinkView({ clientViewsCount: -3 })).toEqual({ viewsCount: 0, firstViewedAt: null, lastViewedAt: null });
  });

  it('State 1 (Rich Data): renders Client Tracking Link Usage KPIs and per-order opens table on OrganizationDetailPage', async () => {
    mockGetOrganizationDetail.mockResolvedValue({
      id: 'org-1',
      name: 'Kano Royal Bespoke',
      createdAt: '2026-01-10T00:00:00Z',
      ownerId: 'user-1',
      ownerEmail: 'owner@kanoroyal.ng',
      ownerName: 'Alhaji Musa',
      affiliateCode: null,
      shops: [{ id: 'shop-1', name: 'Kano Royal Bespoke', isPrimary: true }],
      customerCount: 45,
      orderCount: 10,
      ordersByStatus: { Sewing: 4, Ready: 3, Delivered: 3 },
      trackingLinkUsage: {
        ordersOpenedCount: 4,
        totalClientOpens: 11,
        repeatCheckedOrdersCount: 3,
        orders: [
          {
            orderId: 'ord-1',
            shopId: 'shop-1',
            orgId: 'org-1',
            shopName: 'Kano Royal Bespoke',
            customerName: 'Chief Emeka',
            status: 'Ready',
            viewsCount: 5,
            firstViewedAt: '2026-12-20T09:00:00Z',
            lastViewedAt: '2026-12-24T11:30:00Z',
          },
          {
            orderId: 'ord-2',
            shopId: 'shop-1',
            orgId: 'org-1',
            shopName: 'Kano Royal Bespoke',
            customerName: 'Mrs. Amina Bello',
            status: 'Sewing',
            viewsCount: 2,
            firstViewedAt: '2026-12-22T14:00:00Z',
            lastViewedAt: '2026-12-23T16:00:00Z',
          },
        ],
      },
      staffCount: 3,
      team: [],
      shopActivity: [],
      billingEvents: [],
      auditLogs: [],
    });

    const ui = await OrganizationDetailPage({ params: Promise.resolve({ id: 'org-1' }) });
    render(ui);

    expect(screen.getByText('Client Tracking Link Usage')).toBeDefined();
    expect(screen.getByText('Chief Emeka')).toBeDefined();
    expect(screen.getByText('5x')).toBeDefined();
    expect(screen.getByText('Mrs. Amina Bello')).toBeDefined();
    expect(screen.getByText('40%')).toBeDefined();
  });

  it('State 2 (Sparse Data): renders clean empty state when no clients have opened tracking links yet', async () => {
    mockGetOrganizationDetail.mockResolvedValue({
      id: 'org-2',
      name: 'Fresh Workshop',
      createdAt: '2026-12-20T00:00:00Z',
      ownerId: 'user-2',
      ownerEmail: 'fresh@shop.ng',
      ownerName: 'Tunde',
      affiliateCode: null,
      shops: [{ id: 'shop-2', name: 'Fresh Workshop', isPrimary: true }],
      customerCount: 0,
      orderCount: 0,
      ordersByStatus: {},
      trackingLinkUsage: {
        ordersOpenedCount: 0,
        totalClientOpens: 0,
        repeatCheckedOrdersCount: 0,
        orders: [],
      },
      staffCount: 1,
      team: [],
      shopActivity: [],
      billingEvents: [],
      auditLogs: [],
    });

    const ui = await OrganizationDetailPage({ params: Promise.resolve({ id: 'org-2' }) });
    render(ui);

    expect(screen.getByText(/No clients have opened a tracking link for this workshop yet/i)).toBeDefined();
  });
});
