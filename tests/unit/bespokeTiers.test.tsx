/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import type { Shop, User } from '@/lib/types';
import {
  encodeSubscriptionPlan,
  extractPaystackPlanCode,
  getEffectivePlanLevel,
  getStaffSeatLimit,
  hasBusinessAccess,
  inferIntervalFromAmountKobo,
} from '@/lib/subscription';
import BillingSettingsPage from '@/app/(app)/settings/billing/page';
import StaffSettingsPage from '@/app/(app)/settings/staff/page';
import ActivityLogPage from '@/app/(app)/settings/activity/page';

const mockPush = vi.fn();
const mockReplace = vi.fn();
const mockRefresh = vi.fn();
const mockShowToast = vi.fn();
const mockInitializeSubscription = vi.fn().mockResolvedValue({
  authorizationUrl: '',
  accessCode: '',
  reference: '',
});
const mockDowngradeBusinessToPro = vi.fn().mockResolvedValue({
  success: true,
  mode: 'scheduled',
  effectiveAt: '2027-01-10T00:00:00.000Z',
});
const mockGetAuditLog = vi.fn().mockResolvedValue([
  {
    id: 'log-1',
    shopId: 'shop-biz',
    actorName: 'Ada Owner',
    action: 'payment.recorded',
    diff: { amount: 45000 },
    createdAt: '2026-12-10T10:00:00.000Z',
  },
]);

let mockAuthState: {
  user: Partial<User> | null;
  isOwner: boolean;
  loading: boolean;
} = {
  user: { uid: 'owner-1', name: 'Ada Owner', role: 'OrgAdmin', shopId: 'shop-1', active: true },
  isOwner: true,
  loading: false,
};

let mockDataState: {
  currentShop: Partial<Shop> | null;
  shops: Partial<Shop>[];
  staffMembers: Partial<User>[];
  orders: unknown[];
  isLoaded: boolean;
  refreshShop: () => void;
  addStaff: () => Promise<void>;
  updateStaff: () => Promise<void>;
} = {
  currentShop: null,
  shops: [],
  staffMembers: [],
  orders: [],
  isLoaded: true,
  refreshShop: vi.fn(),
  addStaff: vi.fn().mockResolvedValue(undefined),
  updateStaff: vi.fn().mockResolvedValue(undefined),
};

vi.mock('server-only', () => ({}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    refresh: mockRefresh,
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/settings/billing',
}));

vi.mock('@/lib/hooks/useIsDesktop', () => ({
  useIsDesktop: () => true,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => mockDataState,
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/app/actions/payments', () => ({
  initializeSubscription: (...args: unknown[]) => mockInitializeSubscription(...args),
  confirmSubscriptionPayment: vi.fn().mockResolvedValue({ success: true }),
  startFreeTrial: vi.fn().mockResolvedValue({ authorizationUrl: '' }),
  confirmFreeTrial: vi.fn().mockResolvedValue({ success: true }),
  cancelSubscriptionAction: vi.fn().mockResolvedValue({ ok: true }),
  downgradeBusinessToProAction: (...args: unknown[]) => mockDowngradeBusinessToPro(...args),
  pauseSubscriptionAction: vi.fn().mockResolvedValue({ ok: true }),
  resumeSubscriptionAction: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock('@/app/actions', () => ({
  resetStaffPasswordAction: vi.fn().mockResolvedValue({}),
  getAuditLogAction: (...args: unknown[]) => mockGetAuditLog(...args),
}));

vi.mock('@/app/auth-actions', () => ({
  resendStaffInviteAction: vi.fn().mockResolvedValue({}),
  getPendingStaffInviteIdsAction: vi.fn().mockResolvedValue({ pendingIds: [] }),
}));

vi.mock('@/app/(app)/settings/staff/_components/RunPayrollSheet', () => ({
  default: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid="run-payroll-sheet">Run Payroll Sheet</div> : null,
}));

vi.mock('@/app/(app)/settings/staff/_components/StaffRolesGuideModal', () => ({
  default: () => null,
}));

describe('Bespoke 3-Tier Gating (Free / Pro ₦2,699 / Business ₦5,000)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState = {
      user: { uid: 'owner-1', name: 'Ada Owner', role: 'OrgAdmin', shopId: 'shop-1', active: true },
      isOwner: true,
      loading: false,
    };
    mockDataState = {
      currentShop: null,
      shops: [],
      staffMembers: [],
      orders: [],
      isLoaded: true,
      refreshShop: vi.fn(),
      addStaff: vi.fn().mockResolvedValue(undefined),
      updateStaff: vi.fn().mockResolvedValue(undefined),
    };
  });

  afterEach(() => {
    cleanup();
  });

  describe('Pure Tier Helpers (Rich, Sparse, Edge-Case)', () => {
    it('encodes, extracts, and classifies Free, Pro, and Business subscriptions accurately', () => {
      expect(encodeSubscriptionPlan('PLN_abc123', 'pro')).toBe('PLN_abc123');
      expect(encodeSubscriptionPlan('PLN_xyz789', 'business')).toBe('business:PLN_xyz789');
      expect(extractPaystackPlanCode('business:PLN_xyz789')).toBe('PLN_xyz789');
      expect(extractPaystackPlanCode('invalid-plan')).toBeNull();

      expect(getEffectivePlanLevel({ subscriptionStatus: 'free' })).toBe('free');
      expect(getStaffSeatLimit({ subscriptionStatus: 'free' })).toBe(0);

      const proShop = { subscriptionStatus: 'active', subscriptionPlan: 'PLN_pro123' };
      expect(getEffectivePlanLevel(proShop)).toBe('pro');
      expect(hasBusinessAccess(proShop)).toBe(false);
      expect(getStaffSeatLimit(proShop)).toBe(3);

      const bizShop = { subscriptionStatus: 'active', subscriptionPlan: 'business:PLN_biz456' };
      expect(getEffectivePlanLevel(bizShop)).toBe('business');
      expect(hasBusinessAccess(bizShop)).toBe(true);
      expect(getStaffSeatLimit(bizShop)).toBeNull();

      // Expired Business shop falls back to Free (0 seats, no Business access)
      const expiredBiz = { subscriptionStatus: 'canceled', subscriptionPlan: 'business:PLN_biz456' };
      expect(getEffectivePlanLevel(expiredBiz)).toBe('free');
      expect(hasBusinessAccess(expiredBiz)).toBe(false);
      expect(getStaffSeatLimit(expiredBiz)).toBe(0);

      // Amount matching for Bespoke Business (₦5,000/mo, ₦50,000/yr)
      expect(inferIntervalFromAmountKobo('bespoke', 5000 * 100, undefined, 'business')).toBe('monthly');
      expect(inferIntervalFromAmountKobo('bespoke', 50000 * 100, undefined, 'business')).toBe('yearly');
      expect(inferIntervalFromAmountKobo('bespoke', 2699 * 100, undefined, 'business')).toBeNull();
    });
  });

  describe('Rich / Full Data — Billing, Staff & Activity Log', () => {
    it('renders Free, Pro (₦2,699), and Business (₦5,000) cards and triggers Business checkout', async () => {
      const proShop: Partial<Shop> = {
        id: 'shop-pro',
        name: 'Lekki Bespoke',
        isPrimary: true,
        businessMode: 'bespoke',
        subscriptionStatus: 'active',
        subscriptionPlan: 'PLN_pro123',
      };
      mockDataState = { ...mockDataState, currentShop: proShop, shops: [proShop] };

      render(<BillingSettingsPage />);

      expect(screen.getByTestId('plan-card-pro').textContent).toMatch(/₦2,699/);
      expect(screen.getByTestId('plan-card-pro').textContent).toMatch(/Up to 3 staff \(\+ Owner\)/);
      expect(screen.getByTestId('plan-card-business').textContent).toMatch(/₦5,000/);
      expect(screen.getByTestId('plan-card-business').textContent).toMatch(/Unlimited staff/);
      expect(screen.getByTestId('plan-card-free').textContent).toMatch(/Up to 15 bespoke orders per month/);

      fireEvent.click(screen.getByRole('button', { name: /Upgrade to Business — ₦5,000\/mo/i }));
      await waitFor(() => {
        expect(mockInitializeSubscription).toHaveBeenCalledWith(
          'monthly',
          '/settings/billing?payment=success',
          'business',
          'billing_page'
        );
      });
    });

    it('lets Business workshop with <= 3 staff confirm Switch to Pro and schedules downgrade', async () => {
      const bizShop: Partial<Shop> = {
        id: 'shop-biz-down',
        name: 'Ikoyi Bespoke House',
        isPrimary: true,
        businessMode: 'bespoke',
        subscriptionStatus: 'active',
        subscriptionPlan: 'business:PLN_biz456',
        currentPeriodEnd: '2027-01-10T00:00:00.000Z',
      };
      mockDataState = {
        ...mockDataState,
        currentShop: bizShop,
        shops: [bizShop],
        staffMembers: [
          { uid: 'owner-1', name: 'Ada Owner', role: 'OrgAdmin', email: 'ada@shop.ng', active: true },
          { uid: 's-1', name: 'Staff 1', role: 'Staff', email: 's1@shop.ng', active: true },
          { uid: 's-2', name: 'Staff 2', role: 'BranchManager', email: 's2@shop.ng', active: true },
        ],
      };

      render(<BillingSettingsPage />);

      fireEvent.click(screen.getByRole('button', { name: /Switch to Pro — ₦2,699\/mo/i }));
      expect(screen.getByTestId('downgrade-to-pro-modal')).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Confirm Switch to Pro' }));
      await waitFor(() => {
        expect(mockDowngradeBusinessToPro).toHaveBeenCalledWith('monthly');
      });
      expect(mockShowToast).toHaveBeenCalledWith(
        expect.stringMatching(/Switch to Pro scheduled/i),
        'success'
      );
    });

    it('blocks Business -> Pro switch when workshop has more than 3 active staff and links to Staff Settings', () => {
      const bizShop: Partial<Shop> = {
        id: 'shop-biz-many',
        name: 'Big House',
        isPrimary: true,
        businessMode: 'bespoke',
        subscriptionStatus: 'active',
        subscriptionPlan: 'business:PLN_biz456',
      };
      mockDataState = {
        ...mockDataState,
        currentShop: bizShop,
        shops: [bizShop],
        staffMembers: [
          { uid: 'owner-1', name: 'Owner', role: 'OrgAdmin', email: 'o@shop.ng', active: true },
          { uid: 's-1', name: 'S1', role: 'Staff', email: 's1@shop.ng', active: true },
          { uid: 's-2', name: 'S2', role: 'Staff', email: 's2@shop.ng', active: true },
          { uid: 's-3', name: 'S3', role: 'Staff', email: 's3@shop.ng', active: true },
          { uid: 's-4', name: 'S4', role: 'Accountant', email: 's4@shop.ng', active: true },
          { uid: 's-5', name: 'S5', role: 'BranchManager', email: 's5@shop.ng', active: true },
        ],
      };

      render(<BillingSettingsPage />);

      fireEvent.click(screen.getByRole('button', { name: /Switch to Pro — ₦2,699\/mo/i }));
      const modal = screen.getByTestId('downgrade-to-pro-modal');
      expect(modal.textContent).toMatch(/5 active staff/i);
      expect(modal.textContent).toMatch(/deactivate 2 staff members/i);
      expect(screen.queryByRole('button', { name: 'Confirm Switch to Pro' })).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Manage Staff' }));
      expect(mockPush).toHaveBeenCalledWith('/settings/staff');
    });

    it('restricts Pro staff settings to 3 flexible roles, shows 3-seat counter, and gates Payroll to Business', () => {
      const proShop: Partial<Shop> = {
        id: 'shop-pro',
        name: 'Abuja Tailors',
        isPrimary: true,
        businessMode: 'bespoke',
        subscriptionStatus: 'active',
        subscriptionPlan: 'PLN_pro123',
      };
      mockDataState = {
        ...mockDataState,
        currentShop: proShop,
        shops: [proShop],
        staffMembers: [
          { uid: 'owner-1', name: 'Ada Owner', role: 'OrgAdmin', email: 'ada@shop.ng', active: true },
          { uid: 'staff-1', name: 'Kola Assistant', role: 'Staff', craftRole: 'general', email: 'kola@shop.ng', active: true },
        ],
      };

      const { unmount } = render(<StaffSettingsPage />);

      expect(screen.getByTestId('pro-seat-counter').textContent).toMatch(/1 \/ 3 staff seats used \(\+ Owner\)/);

      // Clicking Run Weekly Payroll on Pro opens Business upsell instead of RunPayrollSheet
      fireEvent.click(screen.getByRole('button', { name: /Run Weekly Payroll · Business/i }));
      expect(screen.queryByTestId('run-payroll-sheet')).toBeNull();
      expect(screen.getByText('Automated Piece-Rate Payroll')).toBeTruthy();
      unmount();

      // Re-mount cleanly and open invite sheet on Pro to verify only 3 flexible small-shop roles
      render(<StaffSettingsPage />);
      fireEvent.click(screen.getByRole('button', { name: 'Register employee' }));
      const specialtySelect = screen.getByLabelText('Role') as HTMLSelectElement;
      const optionValues = Array.from(specialtySelect.options).map((o) => o.value);
      expect(optionValues).toEqual(['general', 'front_desk', 'apprentice']);
      expect(screen.queryByLabelText('App Access Level')).toBeNull();
    });

    it('unlocks all management roles, craft departments, Payroll, and Activity Log on Business', async () => {
      const bizShop: Partial<Shop> = {
        id: 'shop-biz',
        name: 'Victoria Bespoke House',
        isPrimary: true,
        businessMode: 'bespoke',
        subscriptionStatus: 'active',
        subscriptionPlan: 'business:PLN_biz456',
      };
      mockDataState = {
        ...mockDataState,
        currentShop: bizShop,
        shops: [bizShop],
        staffMembers: [
          { uid: 'owner-1', name: 'Ada Owner', role: 'OrgAdmin', email: 'ada@shop.ng', active: true },
          { uid: 'staff-1', name: 'Tunde Cutter', role: 'Staff', craftRole: 'cutter', email: 'tunde@shop.ng', active: true },
        ],
      };

      const { unmount } = render(<StaffSettingsPage />);
      expect(screen.queryByTestId('pro-seat-counter')).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Run Weekly Payroll' }));
      expect(screen.getByTestId('run-payroll-sheet')).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Register employee' }));
      expect(screen.getByLabelText('App Access Level')).toBeTruthy();
      const specialtySelect = screen.getByLabelText('Workshop Specialty') as HTMLSelectElement;
      expect(Array.from(specialtySelect.options).map((o) => o.value)).toContain('cutter');
      unmount();

      render(<ActivityLogPage />);
      expect(screen.queryByTestId('activity-business-gate')).toBeNull();
      await waitFor(() => {
        expect(mockGetAuditLog).toHaveBeenCalledWith('shop-biz');
      });
    });
  });

  describe('Sparse / Minimal & Edge-Case Data', () => {
    it('blocks Pro owner at 3/3 staff cap and gates Activity Log on Pro', () => {
      const proShop: Partial<Shop> = {
        id: 'shop-pro-full',
        isPrimary: true,
        subscriptionStatus: 'active',
        subscriptionPlan: 'PLN_pro123',
      };
      mockDataState = {
        ...mockDataState,
        currentShop: proShop,
        shops: [proShop],
        staffMembers: [
          { uid: 'owner-1', name: 'Owner', role: 'OrgAdmin', email: 'o@s.ng', active: true },
          { uid: 's-1', name: 'S1', role: 'Staff', email: 's1@s.ng', active: true },
          { uid: 's-2', name: 'S2', role: 'Staff', email: 's2@s.ng', active: true },
          { uid: 's-3', name: 'S3', role: 'Staff', email: 's3@s.ng', active: true },
        ],
      };

      const { unmount } = render(<StaffSettingsPage />);
      fireEvent.click(screen.getByRole('button', { name: 'Register employee' }));
      expect(screen.getByText('Need More Than 3 Staff?')).toBeTruthy();
      unmount();

      render(<ActivityLogPage />);
      expect(screen.getByTestId('activity-business-gate')).toBeTruthy();
      expect(mockGetAuditLog).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Upgrade to Business' }));
      expect(mockPush).toHaveBeenCalledWith('/settings/billing');
    });

    it('handles corrupted/null shop data safely without crashing', () => {
      expect(getEffectivePlanLevel(null)).toBe('free');
      expect(getEffectivePlanLevel({ subscriptionStatus: 'unknown_status' as Shop['subscriptionStatus'] })).toBe('free');
      expect(hasBusinessAccess(undefined)).toBe(false);
      expect(getStaffSeatLimit({ subscriptionStatus: 'active', subscriptionPlan: '' })).toBe(3);
    });
  });
});

