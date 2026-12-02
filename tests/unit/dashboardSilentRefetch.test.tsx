/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, waitFor, cleanup } from '@testing-library/react';
import { SWRConfig } from 'swr';

// Capture Supabase auth + realtime callbacks so tests can simulate TOKEN_REFRESHED,
// transient profile errors, and heartbeat-only profiles UPDATE events in real time.
let authStateCallback: ((event: string, session: unknown) => void) | null = null;
const realtimeHandlers = new Map<string, (payload: unknown) => void>();
const profileQueryMock = vi.fn();
const getSessionMock = vi.fn();

const mockChannel = {
  on: vi.fn((_type: string, filter: { table: string }, cb: (payload: unknown) => void) => {
    realtimeHandlers.set(filter.table, cb);
    return mockChannel;
  }),
  subscribe: vi.fn(() => mockChannel),
};

const mockSupabaseClient = {
  auth: {
    getSession: (...args: unknown[]) => getSessionMock(...args),
    onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => void) => {
      authStateCallback = cb;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    }),
    signOut: vi.fn().mockResolvedValue({}),
  },
  from: vi.fn(() => ({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        single: () => profileQueryMock(),
      })),
    })),
  })),
  channel: vi.fn(() => mockChannel),
  removeChannel: vi.fn(),
};

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => mockSupabaseClient,
}));

const getShopBundleMock = vi.fn();
const getOrgBranchesMock = vi.fn();

vi.mock('@/app/actions', () => ({
  getShopBundle: (...args: unknown[]) => getShopBundleMock(...args),
  getOrgBranches: (...args: unknown[]) => getOrgBranchesMock(...args),
  addOrderAction: vi.fn(),
  addOrderBatchAction: vi.fn(),
  updateOrderStatusAction: vi.fn(),
  updateOrderAction: vi.fn(),
  addCustomerAction: vi.fn(),
  updateCustomerMeasurementsAction: vi.fn(),
  updateCustomerStyleProfileAction: vi.fn(),
  deleteCustomerStyleProfileAction: vi.fn(),
  updateCustomerProfileAction: vi.fn(),
  updateStaffAction: vi.fn(),
  updateShopAction: vi.fn(),
  upsertCustomStyleAction: vi.fn(),
  renameCustomStyleEverywhereAction: vi.fn(),
  getStaff: vi.fn(),
  deleteCustomerAction: vi.fn(),
  deleteOrderAction: vi.fn(),
  logShopExceptionAction: vi.fn(),
  resolveShopExceptionAction: vi.fn(),
}));

vi.mock('@/app/auth-actions', () => ({
  createStaffAccount: vi.fn(),
}));

vi.mock('@/lib/streakClient', () => ({
  logStreakAction: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/lib/xp', () => ({
  isXpSystemEnabled: () => false,
}));

vi.mock('@/lib/haptics', () => ({
  triggerHaptic: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/dashboard',
}));

vi.mock('@/components/layout/PageLayout/PageLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="page-layout">{children}</div>
  ),
}));

vi.mock('@/components/layout/TopBar/TopBar', () => ({
  default: () => <div data-testid="top-bar" />,
}));

vi.mock('@/app/(app)/dashboard/_components/DashboardSkeleton', () => ({
  default: () => <div data-testid="dashboard-skeleton">Loading Dashboard...</div>,
}));

vi.mock('@/app/(app)/dashboard/_components/OwnerDashboard', () => ({
  default: ({ orders, staffMembers }: { orders: unknown[]; staffMembers: unknown[] }) => (
    <div data-testid="owner-dashboard">
      Orders: {orders.length} | Staff: {staffMembers.length}
    </div>
  ),
}));

vi.mock('@/app/(app)/dashboard/_components/StaffDashboard', () => ({
  default: ({ orders }: { orders: unknown[] }) => (
    <div data-testid="staff-dashboard">Staff Orders: {orders.length}</div>
  ),
}));

import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { DataProvider, useData } from '@/contexts/DataContext';
import DashboardPage from '@/app/(app)/dashboard/page';

const RICH_PROFILE = {
  id: 'user-owner-1',
  shop_id: 'shop-1',
  org_id: 'org-1',
  name: 'Master Tailor',
  role: 'OrgAdmin',
  active: true,
  avatar_url: 'https://example.com/avatar.jpg',
  created_at: '2026-01-01T00:00:00Z',
};

const RICH_BUNDLE = {
  shop: {
    id: 'shop-1',
    orgId: 'org-1',
    name: 'Baan Fashion House',
    businessMode: 'bespoke',
    streakLastCountedAt: new Date().toISOString(),
  },
  orders: [
    { id: 'ord-1', customerName: 'Adaeze', totalPrice: 120000, status: 'Cutting' },
    { id: 'ord-2', customerName: 'Chidi', totalPrice: 85000, status: 'Sewing' },
  ],
  customers: [{ id: 'cust-1', fullName: 'Adaeze' }],
  staffMembers: [
    {
      uid: 'user-owner-1',
      name: 'Master Tailor',
      email: 'owner@workshop.ng',
      role: 'OrgAdmin',
      shopId: 'shop-1',
      orgId: 'org-1',
      active: true,
      avatarUrl: 'https://example.com/avatar.jpg',
      createdAt: '2026-01-01T00:00:00Z',
    },
  ],
  exceptions: [],
  inventory: [],
  calendarEvents: [],
};

const SPARSE_BUNDLE = {
  shop: {
    id: 'shop-sparse',
    orgId: 'org-sparse',
    name: 'New Shop',
    businessMode: 'bespoke',
    streakLastCountedAt: new Date().toISOString(),
  },
  orders: [],
  customers: [],
  staffMembers: [],
  exceptions: [],
  inventory: [],
  calendarEvents: [],
};

function renderDashboardWithProviders(extraChild?: React.ReactNode) {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <AuthProvider>
        <DataProvider>
          <DashboardPage />
          {extraChild}
        </DataProvider>
      </AuthProvider>
    </SWRConfig>
  );
}

describe('Dashboard silent background refetch & zero-skeleton-flash guarantees', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authStateCallback = null;
    realtimeHandlers.clear();
    sessionStorage.clear();
    localStorage.clear();
    getOrgBranchesMock.mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('Rich Data State: keeps OwnerDashboard mounted (never flashes skeleton) on TOKEN_REFRESHED and heartbeat-only profiles updates', async () => {
    getSessionMock.mockResolvedValue({
      data: { session: { user: { id: 'user-owner-1', email: 'owner@workshop.ng' } } },
    });
    profileQueryMock.mockResolvedValue({ data: RICH_PROFILE, error: null });
    getShopBundleMock.mockResolvedValue(RICH_BUNDLE);

    renderDashboardWithProviders();

    await waitFor(() => {
      expect(screen.getByTestId('owner-dashboard').textContent).toContain('Orders: 2 | Staff: 1');
    });
    expect(screen.queryByTestId('dashboard-skeleton')).toBeNull();

    const initialProfileCalls = profileQueryMock.mock.calls.length;
    const initialBundleCalls = getShopBundleMock.mock.calls.length;

    // 1. Simulate background JWT TOKEN_REFRESHED event from Supabase
    await act(async () => {
      authStateCallback?.('TOKEN_REFRESHED', {
        user: { id: 'user-owner-1', email: 'owner@workshop.ng' },
      });
    });

    // TOKEN_REFRESHED for the same loaded user must not re-query profiles or flash skeleton
    expect(profileQueryMock.mock.calls.length).toBe(initialProfileCalls);
    expect(screen.getByTestId('owner-dashboard')).toBeTruthy();
    expect(screen.queryByTestId('dashboard-skeleton')).toBeNull();

    // 2. Simulate /api/heartbeat updating profiles.last_active_at via Realtime
    const profileRealtimeHandler = realtimeHandlers.get('profiles');
    expect(profileRealtimeHandler).toBeDefined();

    await act(async () => {
      profileRealtimeHandler?.({
        eventType: 'UPDATE',
        new: {
          id: 'user-owner-1',
          name: 'Master Tailor',
          role: 'OrgAdmin',
          active: true,
          avatar_url: 'https://example.com/avatar.jpg',
          craft_role: null,
          last_active_at: new Date().toISOString(),
        },
      });
      await new Promise((r) => setTimeout(r, 450));
    });

    // Heartbeat-only update must NOT trigger a full shop bundle refetch or skeleton flash
    expect(getShopBundleMock.mock.calls.length).toBe(initialBundleCalls);
    expect(screen.getByTestId('owner-dashboard')).toBeTruthy();
    expect(screen.queryByTestId('dashboard-skeleton')).toBeNull();
  });

  it('Sparse Data State: silent manual refreshShop keeps empty workshop dashboard mounted without entering load state', async () => {
    getSessionMock.mockResolvedValue({
      data: { session: { user: { id: 'user-sparse-1', email: 'sparse@workshop.ng' } } },
    });
    profileQueryMock.mockResolvedValue({
      data: { ...RICH_PROFILE, id: 'user-sparse-1', shop_id: 'shop-sparse', org_id: 'org-sparse' },
      error: null,
    });
    getShopBundleMock.mockResolvedValue(SPARSE_BUNDLE);

    let triggerRefresh: (() => void) | null = null;
    function RefreshHarness() {
      const { refreshShop } = useData();
      triggerRefresh = refreshShop;
      return null;
    }

    renderDashboardWithProviders(<RefreshHarness />);

    await waitFor(() => {
      expect(screen.getByTestId('owner-dashboard').textContent).toContain('Orders: 0 | Staff: 0');
    });

    // Trigger a slow background refetch and verify the skeleton never replaces the UI
    let resolvePending!: (val: typeof SPARSE_BUNDLE) => void;
    getShopBundleMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePending = resolve;
        })
    );

    await act(async () => {
      triggerRefresh?.();
    });

    // While refetch is in flight, dashboard must remain mounted (NO skeleton)
    expect(screen.getByTestId('owner-dashboard')).toBeTruthy();
    expect(screen.queryByTestId('dashboard-skeleton')).toBeNull();

    await act(async () => {
      resolvePending(SPARSE_BUNDLE);
    });

    expect(screen.getByTestId('owner-dashboard')).toBeTruthy();
    expect(screen.queryByTestId('dashboard-skeleton')).toBeNull();
  });

  it('Edge-Case / Corrupted Data State: transient profile network error preserves user & dashboard, while SIGNED_OUT clears user', async () => {
    getSessionMock.mockResolvedValue({
      data: { session: { user: { id: 'user-owner-1', email: 'owner@workshop.ng' } } },
    });
    profileQueryMock.mockResolvedValueOnce({ data: RICH_PROFILE, error: null });
    getShopBundleMock.mockResolvedValue(RICH_BUNDLE);

    let latestNeedsOnboarding = false;
    function AuthProbe() {
      const { needsOnboarding } = useAuth();
      latestNeedsOnboarding = needsOnboarding;
      return null;
    }

    renderDashboardWithProviders(<AuthProbe />);

    await waitFor(() => {
      expect(screen.getByTestId('owner-dashboard')).toBeTruthy();
    });

    // Simulate a transient network error during SIGNED_IN re-sync
    profileQueryMock.mockResolvedValueOnce({
      data: null,
      error: { code: 'FETCH_ERROR', message: 'Failed to fetch' },
    });

    await act(async () => {
      authStateCallback?.('SIGNED_IN', {
        user: { id: 'user-owner-1', email: 'owner@workshop.ng' },
      });
    });

    // Must NOT wipe user, must NOT set needsOnboarding, must NOT flash skeleton
    expect(latestNeedsOnboarding).toBe(false);
    expect(screen.getByTestId('owner-dashboard')).toBeTruthy();
    expect(screen.queryByTestId('dashboard-skeleton')).toBeNull();

    // Now simulate an explicit SIGNED_OUT (null session) — must cleanly clear
    await act(async () => {
      authStateCallback?.('SIGNED_OUT', null);
    });

    await waitFor(() => {
      expect(screen.getByTestId('dashboard-skeleton')).toBeTruthy();
    });
  });
});
