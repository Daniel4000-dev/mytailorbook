// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { isCapacitorNative, isCapacitorAndroid, isCapacitorIos } from '@/lib/nativeShell';
import LoginPage from '@/app/(auth)/login/page';
import BillingSettingsPage from '@/app/(app)/settings/billing/page';

vi.mock('@/app/actions/payments', () => ({
  initializeSubscription: vi.fn(),
  confirmSubscriptionPayment: vi.fn(),
  startFreeTrial: vi.fn(),
  confirmFreeTrial: vi.fn(),
  cancelSubscriptionAction: vi.fn(),
  downgradeBusinessToProAction: vi.fn(),
  pauseSubscriptionAction: vi.fn(),
  resumeSubscriptionAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/settings/billing',
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'owner-1', name: 'Bola', role: 'Owner' },
    isOwner: true,
    loading: false,
    login: vi.fn(),
    signInWithGoogle: vi.fn(),
  }),
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    currentShop: { id: 'shop-1', name: 'Bola Workshop', isPrimary: true, subscriptionStatus: 'free', businessMode: 'bespoke' },
    shops: [{ id: 'shop-1', name: 'Bola Workshop', isPrimary: true, subscriptionStatus: 'free', businessMode: 'bespoke' }],
    orders: [],
    staffMembers: [],
    refreshShop: vi.fn(),
  }),
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

vi.mock('@/lib/hooks/useIsDesktop', () => ({
  useIsDesktop: () => false,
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
  default: ({ title }: { title?: string }) => <header>{title}</header>,
}));

vi.mock('@/components/ui/BrandIcon/BrandIcon', () => ({
  default: () => <span data-testid="brand-icon" />,
}));

vi.mock('@/components/ui/BrandWordmark/BrandWordmark', () => ({
  default: () => <span data-testid="brand-wordmark" />,
}));

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span data-testid={`sym-${name}`} />,
}));

function setCapacitorMock(mock: unknown) {
  (window as unknown as { Capacitor?: unknown }).Capacitor = mock;
}

describe('Capacitor Native Shell & Play Store Guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setCapacitorMock(undefined);
  });

  afterEach(() => {
    cleanup();
    setCapacitorMock(undefined);
  });

  it('State 1 (Native Android Shell): detects Capacitor Android, hides embedded Google OAuth on /login, and hides Paystack checkout on /settings/billing', async () => {
    setCapacitorMock({
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    });

    expect(isCapacitorNative()).toBe(true);
    expect(isCapacitorAndroid()).toBe(true);
    expect(isCapacitorIos()).toBe(false);

    render(<LoginPage />);
    await waitFor(() => {
      expect(screen.queryByText(/Sign in with Google/i)).toBeNull();
    });
    cleanup();

    render(<BillingSettingsPage />);
    await waitFor(() => {
      expect(screen.getByTestId('native-billing-notice')).toBeTruthy();
      expect(screen.getByText(/Current Plan: Free Plan/i)).toBeTruthy();
    });
    expect(screen.queryByText(/Upgrade to Pro/i)).toBeNull();
  });

  it('State 2 (Standard Web / PWA): shows Google OAuth on /login and normal Paystack plans on /settings/billing', async () => {
    expect(isCapacitorNative()).toBe(false);
    expect(isCapacitorAndroid()).toBe(false);

    render(<LoginPage />);
    expect(screen.getByText(/Sign in with Google/i)).toBeTruthy();
    cleanup();

    render(<BillingSettingsPage />);
    expect(screen.queryByTestId('native-billing-notice')).toBeNull();
  });

  it('State 3 (Edge-Case / Malformed Capacitor Global): fails safely to web mode without crashing', () => {
    setCapacitorMock({
      isNativePlatform: () => {
        throw new Error('bridge unavailable');
      },
    });
    expect(isCapacitorNative()).toBe(false);
    expect(isCapacitorAndroid()).toBe(false);
    expect(isCapacitorIos()).toBe(false);
  });
});

