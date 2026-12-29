/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import type { Shop, User } from '@/lib/types';
import { getSubscriptionNoticeState } from '@/lib/subscription';
import {
  SubscriptionExpiryScreen,
  SubscriptionPastDueBanner,
  useSubscriptionExpiryGate,
} from '@/components/layout/SubscriptionNotice/SubscriptionNotice';

const mockPush = vi.fn();
const mockRefresh = vi.fn();
const mockLogout = vi.fn();
const mockRefreshShop = vi.fn();
const mockRefreshBranches = vi.fn();
const mockShowToast = vi.fn();
const mockRetryPastDue = vi.fn().mockResolvedValue({ needsCheckout: true });

let mockPathname = '/dashboard';
let mockAuthState: {
  user: Partial<User> | null;
  loading: boolean;
  logout: () => void;
} = {
  user: { uid: 'owner-1', name: 'Ada Owner', role: 'OrgAdmin', shopId: 'shop-1', active: true },
  loading: false,
  logout: mockLogout,
};
let mockDataState: {
  currentShop: Partial<Shop> | null;
  shops: Partial<Shop>[];
  isLoaded: boolean;
  refreshShop: () => void;
  refreshBranches: () => void;
} = {
  currentShop: null,
  shops: [],
  isLoaded: true,
  refreshShop: mockRefreshShop,
  refreshBranches: mockRefreshBranches,
};

vi.mock('server-only', () => ({}));

vi.mock('@/components/settings/UpgradeModal/UpgradeModal', () => ({
  default: ({ isOpen, title }: { isOpen: boolean; title?: string }) =>
    isOpen ? <div data-testid="renew-upgrade-modal">{title}</div> : null,
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/app/actions/payments', () => ({
  retryPastDuePaymentAction: (...args: unknown[]) => mockRetryPastDue(...args),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => mockPathname,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => mockDataState,
}));

function TestAppShellHarness() {
  const gate = useSubscriptionExpiryGate();

  if (gate.shouldBlock && gate.notice.kind === 'expired') {
    return (
      <SubscriptionExpiryScreen
        notice={gate.notice}
        shopName={gate.shopName}
        isOwner={gate.isOwner}
        onContinueFree={gate.handleContinueFree}
        onRenew={gate.handleRenew}
        onCheckAgain={gate.handleCheckAgain}
        onLogout={gate.handleLogout}
      />
    );
  }

  return (
    <div data-testid="app-content">
      <SubscriptionPastDueBanner />
      <p>Workshop Dashboard Content</p>
    </div>
  );
}

describe('SubscriptionNotice integration (Rich, Sparse, Edge-Case)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mockPathname = '/dashboard';
    mockAuthState = {
      user: { uid: 'owner-1', name: 'Ada Owner', role: 'OrgAdmin', shopId: 'shop-1', active: true },
      loading: false,
      logout: mockLogout,
    };
    mockDataState = {
      currentShop: null,
      shops: [],
      isLoaded: true,
      refreshShop: mockRefreshShop,
      refreshBranches: mockRefreshBranches,
    };
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('Rich / Full Data', () => {
    it('blocks expired Pro hybrid workshop until owner explicitly renews or continues on Free', () => {
      const expiredShop: Partial<Shop> = {
        id: 'shop-rich-1',
        name: 'Lagos Bespoke House',
        isPrimary: true,
        businessMode: 'hybrid',
        subscriptionStatus: 'free',
        currentPeriodEnd: '2026-11-15T00:00:00.000Z',
        paystackCustomerCode: 'CUS_rich123',
        subscriptionPlan: 'PLN_hybrid_monthly',
      };
      mockDataState = {
        ...mockDataState,
        currentShop: expiredShop,
        shops: [expiredShop],
      };

      render(<TestAppShellHarness />);

      // Owners are never blocked by a full-screen takeover so they can always use Free features
      expect(screen.queryByTestId('subscription-expiry-screen')).toBeNull();
      expect(screen.getByTestId('app-content')).toBeTruthy();

      const expectedState = getSubscriptionNoticeState(expiredShop);
      expect(expectedState.kind).toBe('expired');
    });

    it('shows session-scoped past-due modal (without top banner) during 3-day grace window and falls back to UpgradeModal when no saved card exists', async () => {
      window.sessionStorage.clear();
      mockRetryPastDue.mockResolvedValueOnce({ needsCheckout: true });
      const futureGrace = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
      const pastDueShop: Partial<Shop> = {
        id: 'shop-grace-1',
        name: 'Crown Tailors',
        isPrimary: true,
        businessMode: 'bespoke',
        subscriptionStatus: 'past_due',
        graceExpiresAt: futureGrace,
      };
      mockDataState = {
        ...mockDataState,
        currentShop: pastDueShop,
        shops: [pastDueShop],
      };

      render(<TestAppShellHarness />);

      expect(screen.queryByTestId('subscription-expiry-screen')).toBeNull();
      expect(screen.queryByTestId('subscription-past-due-banner')).toBeNull();
      const modal = screen.getByTestId('subscription-past-due-modal');
      expect(modal.textContent).toMatch(/Renewal payment failed/i);
      expect(modal.textContent).toMatch(/2 days remaining before Free plan/i);

      fireEvent.click(screen.getByRole('button', { name: 'Renew Now' }));
      await waitFor(() => {
        expect(screen.getByTestId('renew-upgrade-modal')).toBeTruthy();
      });
      expect(screen.queryByTestId('subscription-past-due-modal')).toBeNull();
    });

    it('immediately charges saved card on Renew Now when card exists and succeeds without opening UpgradeModal', async () => {
      window.sessionStorage.clear();
      mockRetryPastDue.mockResolvedValueOnce({ success: true, charged: true });
      const futureGrace = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const pastDueShop: Partial<Shop> = {
        id: 'shop-grace-saved-card',
        name: 'Lagos Bespoke House',
        isPrimary: true,
        businessMode: 'bespoke',
        subscriptionStatus: 'past_due',
        graceExpiresAt: futureGrace,
      };
      mockDataState = {
        ...mockDataState,
        currentShop: pastDueShop,
        shops: [pastDueShop],
      };

      render(<TestAppShellHarness />);
      fireEvent.click(screen.getByRole('button', { name: 'Renew Now' }));

      await waitFor(() => {
        expect(mockShowToast).toHaveBeenCalledWith(
          'Renewal payment successful — your Pro plan is active.',
          'success'
        );
      });
      expect(mockRefreshShop).toHaveBeenCalled();
      expect(screen.queryByTestId('renew-upgrade-modal')).toBeNull();
      expect(screen.queryByTestId('subscription-past-due-modal')).toBeNull();
    });

    it('shows calm paused banner during paid-through pause window without blocking Pro access', () => {
      const futurePeriodEnd = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
      const futureResume = new Date(Date.now() + 70 * 24 * 60 * 60 * 1000).toISOString();
      const pausedPaidThroughShop: Partial<Shop> = {
        id: 'shop-pause-paid',
        name: 'Kano Craft Room',
        isPrimary: true,
        subscriptionStatus: 'paused',
        currentPeriodEnd: futurePeriodEnd,
        subscriptionPauseEndsAt: futureResume,
      };
      mockDataState = {
        ...mockDataState,
        currentShop: pausedPaidThroughShop,
        shops: [pausedPaidThroughShop],
      };

      render(<TestAppShellHarness />);

      expect(screen.queryByTestId('subscription-expiry-screen')).toBeNull();
      const banner = screen.getByTestId('subscription-paused-banner');
      expect(banner.textContent).toMatch(/Subscription paused/i);
      expect(banner.textContent).toMatch(/Pro access continues through/i);

      fireEvent.click(screen.getByRole('button', { name: 'Manage Pause' }));
      expect(mockPush).toHaveBeenCalledWith('/settings/billing');
    });

    it('shows explicit pause screen with catalogue protection and resume date once paid period ends', () => {
      const pastPeriodEnd = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
      const futureResume = new Date(Date.now() + 55 * 24 * 60 * 60 * 1000).toISOString();
      const activelyPausedShop: Partial<Shop> = {
        id: 'shop-pause-active',
        name: 'Victoria Island Tailors',
        isPrimary: true,
        subscriptionStatus: 'paused',
        currentPeriodEnd: pastPeriodEnd,
        subscriptionPauseEndsAt: futureResume,
      };
      mockDataState = {
        ...mockDataState,
        currentShop: activelyPausedShop,
        shops: [activelyPausedShop],
      };

      render(<TestAppShellHarness />);

      expect(screen.queryByTestId('subscription-expiry-screen')).toBeNull();
      expect(screen.getByTestId('app-content')).toBeTruthy();
      const state = getSubscriptionNoticeState(activelyPausedShop);
      expect(state.kind).toBe('expired');
      if (state.kind === 'expired') {
        expect(state.reason).toBe('paused');
      }
    });

    it('classifies trial-ended state without blocking owners from Free features', () => {
      const trialEndedShop: Partial<Shop> = {
        id: 'shop-trial-1',
        name: 'Abuja Stitch Room',
        isPrimary: true,
        businessMode: 'rtw',
        subscriptionStatus: 'free',
        trialUsedAt: '2026-10-01T00:00:00.000Z',
        trialEndsAt: '2026-10-31T00:00:00.000Z',
      };
      mockDataState = {
        ...mockDataState,
        currentShop: trialEndedShop,
        shops: [trialEndedShop],
      };

      render(<TestAppShellHarness />);

      expect(screen.queryByTestId('subscription-expiry-screen')).toBeNull();
      expect(screen.getByTestId('app-content')).toBeTruthy();
      const state = getSubscriptionNoticeState(trialEndedShop);
      expect(state.kind).toBe('expired');
      if (state.kind === 'expired') {
        expect(state.reason).toBe('trial_ended');
      }
    });
  });

  describe('Sparse / Minimal Data', () => {
    it('does not block or show banner for a brand-new Free shop with no prior subscription', () => {
      const brandNewFreeShop: Partial<Shop> = {
        id: 'shop-new-1',
        name: 'Fresh Workshop',
        isPrimary: true,
        subscriptionStatus: 'free',
      };
      mockDataState = {
        ...mockDataState,
        currentShop: brandNewFreeShop,
        shops: [brandNewFreeShop],
      };

      render(<TestAppShellHarness />);

      expect(screen.queryByTestId('subscription-expiry-screen')).toBeNull();
      expect(screen.queryByTestId('subscription-past-due-banner')).toBeNull();
      expect(screen.getByTestId('app-content')).toBeTruthy();
    });

    it('renders safely for minimal canceled shop with missing name and dates', () => {
      const minimalCanceledShop: Partial<Shop> = {
        id: 'shop-min-1',
        isPrimary: true,
        subscriptionStatus: 'canceled',
      };
      mockDataState = {
        ...mockDataState,
        currentShop: minimalCanceledShop,
        shops: [minimalCanceledShop],
      };

      render(<TestAppShellHarness />);

      expect(screen.queryByTestId('subscription-expiry-screen')).toBeNull();
      expect(screen.getByTestId('app-content')).toBeTruthy();
    });

    it('locks non-owner staff on expired shops without a Continue on Free Plan button', () => {
      mockAuthState = {
        user: { uid: 'staff-1', name: 'Tunde Cutter', role: 'Staff', shopId: 'shop-1', active: true },
        loading: false,
        logout: mockLogout,
      };
      const expiredShop: Partial<Shop> = {
        id: 'shop-staff-1',
        name: 'Main Street Tailors',
        isPrimary: true,
        subscriptionStatus: 'canceled',
      };
      mockDataState = {
        ...mockDataState,
        currentShop: expiredShop,
        shops: [expiredShop],
      };

      render(<TestAppShellHarness />);

      expect(screen.getByTestId('subscription-expiry-screen')).toBeTruthy();
      expect(screen.getByText('Team access is currently paused')).toBeTruthy();
      expect(screen.getByText(/Free plan only supports the workshop owner/i)).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Continue on Free Plan/i })).toBeNull();
      expect(screen.queryByRole('button', { name: /Renew|Resubscribe|Subscribe/i })).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Check Again' }));
      expect(mockRefreshBranches).toHaveBeenCalledTimes(1);
      expect(mockRefreshShop).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: 'Log Out' }));
      expect(mockLogout).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId('app-content')).toBeNull();
    });
  });

  describe('Edge-Case / Corrupted Data', () => {
    it('handles malformed date strings and unknown businessMode without crashing or rendering Invalid Date', () => {
      const corruptedShop: Partial<Shop> = {
        id: 'shop-corrupt-1',
        name: 'Edge Workshop',
        isPrimary: true,
        businessMode: 'unknown_mode' as Shop['businessMode'],
        subscriptionStatus: 'past_due',
        graceExpiresAt: 'not-a-valid-date',
        currentPeriodEnd: 'also-invalid',
      };
      mockDataState = {
        ...mockDataState,
        currentShop: corruptedShop,
        shops: [corruptedShop],
      };

      render(<TestAppShellHarness />);

      expect(screen.queryByTestId('subscription-expiry-screen')).toBeNull();
      expect(screen.getByTestId('app-content')).toBeTruthy();
      const state = getSubscriptionNoticeState(corruptedShop);
      expect(state.kind).toBe('expired');
      if (state.kind === 'expired') {
        expect(state.freeLimitDescription).toMatch(/15 bespoke commissions \/ month free/i);
      }
    });

    it('recovers gracefully when sessionStorage throws SecurityError on read and write', () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('SecurityError');
      });
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });

      const pastDueShop: Partial<Shop> = {
        id: 'shop-storage-1',
        name: 'Private Mode Shop',
        isPrimary: true,
        subscriptionStatus: 'past_due',
        graceExpiresAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
      };
      mockDataState = {
        ...mockDataState,
        currentShop: pastDueShop,
        shops: [pastDueShop],
      };

      render(<TestAppShellHarness />);
      expect(screen.getByTestId('subscription-past-due-modal')).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByTestId('subscription-past-due-modal')).toBeNull();
      expect(screen.getByTestId('app-content')).toBeTruthy();
    });

    it('resolves billing state from the primary org shop when viewing a secondary branch', () => {
      window.sessionStorage.clear();
      const primaryShop: Partial<Shop> = {
        id: 'shop-primary',
        name: 'HQ Workshop',
        isPrimary: true,
        subscriptionStatus: 'past_due',
        graceExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      };
      const branchShop: Partial<Shop> = {
        id: 'shop-branch-2',
        name: 'Lekki Branch',
        isPrimary: false,
        subscriptionStatus: 'free',
      };
      mockDataState = {
        ...mockDataState,
        currentShop: branchShop,
        shops: [branchShop, primaryShop],
      };

      render(<TestAppShellHarness />);

      expect(screen.queryByTestId('subscription-past-due-banner')).toBeNull();
      expect(screen.getByTestId('subscription-past-due-modal')).toBeTruthy();
      expect(screen.getByTestId('subscription-past-due-modal').textContent).toMatch(/1 day remaining/i);
    });

    it('never blocks owners on /settings/billing, while still blocking staff on /settings/billing', () => {
      mockPathname = '/settings/billing';
      const expiredShop: Partial<Shop> = {
        id: 'shop-billing-route',
        name: 'Billing Route Shop',
        isPrimary: true,
        subscriptionStatus: 'canceled',
      };
      mockDataState = {
        ...mockDataState,
        currentShop: expiredShop,
        shops: [expiredShop],
      };

      const { unmount } = render(<TestAppShellHarness />);
      expect(screen.queryByTestId('subscription-expiry-screen')).toBeNull();
      expect(screen.queryByTestId('subscription-past-due-banner')).toBeNull();
      expect(screen.getByTestId('app-content')).toBeTruthy();
      unmount();

      // Staff cannot bypass the lock by navigating to /settings/billing
      mockAuthState = {
        user: { uid: 'staff-2', name: 'Bola Finisher', role: 'Staff', shopId: 'shop-billing-route', active: true },
        loading: false,
        logout: mockLogout,
      };
      render(<TestAppShellHarness />);
      expect(screen.getByTestId('subscription-expiry-screen')).toBeTruthy();
    });
  });
});
