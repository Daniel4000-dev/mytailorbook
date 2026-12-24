// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import ActivityClient from '@/app/(admin)/admin/activity/ActivityClient';
import type { DeletedAccountRecord } from '@/lib/admin/queries';

describe('Admin Deleted Accounts Permanent Log UI', () => {
  afterEach(() => {
    cleanup();
  });

  it('State 1 (Rich Data): renders Deleted Accounts KPI card and full workshop/staff deletion table', () => {
    const deletedAccounts: DeletedAccountRecord[] = [
      {
        id: 'del-1',
        accountType: 'shop',
        shopId: 'shop-del-1',
        orgId: 'org-del-1',
        shopName: 'Abuja Gold Tailors',
        ownerName: 'Ibrahim Bello',
        subscriptionStatus: 'free',
        subscriptionPlan: 'free',
        ordersCount: 14,
        customersCount: 9,
        staffCount: 2,
        streakCurrent: 3,
        streakBest: 11,
        xp: 450,
        shopCreatedAt: '2026-09-01T10:00:00Z',
        deletedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: 'del-2',
        accountType: 'staff',
        shopId: 'shop-active-1',
        orgId: 'org-active-1',
        shopName: 'Victoria Island Bespoke',
        ownerName: 'Chidi Cutter',
        subscriptionStatus: null,
        subscriptionPlan: null,
        ordersCount: 0,
        customersCount: 0,
        staffCount: 0,
        streakCurrent: 0,
        streakBest: 0,
        xp: 0,
        shopCreatedAt: null,
        deletedAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
      },
    ];

    render(<ActivityClient initialEntries={[]} deletedAccounts={deletedAccounts} />);

    expect(screen.getByText('Deleted Accounts Log')).toBeDefined();
    expect(screen.getByText('Abuja Gold Tailors')).toBeDefined();
    expect(screen.getByText('Ibrahim Bello')).toBeDefined();
    expect(screen.getByText('14 orders · 9 clients')).toBeDefined();
    expect(screen.getByText('11d (was 3d)')).toBeDefined();
    expect(screen.getByText('Chidi Cutter')).toBeDefined();
    expect(screen.getByText(/1 shops · 1 staff/i)).toBeDefined();
  });

  it('State 2 (Sparse Data): renders clean empty state when no accounts have been deleted', () => {
    render(<ActivityClient initialEntries={[]} deletedAccounts={[]} />);
    expect(screen.getByText(/No self-deleted accounts recorded yet/i)).toBeDefined();
  });

  it('State 3 (Edge-Case Data): handles missing shopName, ownerName, and zero streak safely', () => {
    const deletedAccounts: DeletedAccountRecord[] = [
      {
        id: 'del-edge',
        accountType: 'shop',
        shopId: null,
        orgId: null,
        shopName: null,
        ownerName: null,
        subscriptionStatus: null,
        subscriptionPlan: null,
        ordersCount: 0,
        customersCount: 0,
        staffCount: 0,
        streakCurrent: 0,
        streakBest: 0,
        xp: 0,
        shopCreatedAt: null,
        deletedAt: '2026-12-24T10:00:00Z',
      },
    ];

    render(<ActivityClient initialEntries={[]} deletedAccounts={deletedAccounts} />);
    expect(screen.getByText('Unnamed Workshop')).toBeDefined();
    expect(screen.getByText('0 orders · 0 clients')).toBeDefined();
  });
});

