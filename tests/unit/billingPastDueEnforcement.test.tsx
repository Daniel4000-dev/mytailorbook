// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import crypto from 'crypto';
import { handlePaystackWebhook } from '@/lib/billing/webhookHandler';
import { SubscriptionPastDueBanner } from '@/components/layout/SubscriptionNotice/SubscriptionNotice';
import { getSubscriptionNoticeState, hasActiveProAccess } from '@/lib/subscription';

const mockPush = vi.fn();
const mockUpdate = vi.fn();
const mockCreateNotification = vi.fn();
const mockRecordEvent = vi.fn();

let mockShopRow: Record<string, unknown> | null = null;
let mockBannerShop: Record<string, unknown> | null = null;

vi.mock('server-only', () => ({}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

vi.mock('@/app/actions/payments', () => ({
  retryPastDuePaymentAction: vi.fn().mockResolvedValue({ needsCheckout: true }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, refresh: vi.fn() }),
  usePathname: () => '/dashboard',
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'owner-1', name: 'Owner', role: 'OrgAdmin' },
    loading: false,
    logout: vi.fn(),
  }),
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    currentShop: mockBannerShop,
    shops: mockBannerShop ? [mockBannerShop] : [],
    isLoaded: true,
    refreshShop: vi.fn(),
    refreshBranches: vi.fn(),
  }),
}));

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span data-testid={`sym-${name}`} />,
}));

vi.mock('@/components/settings/UpgradeModal/UpgradeModal', () => ({
  default: ({ isOpen, title }: { isOpen: boolean; title?: string }) =>
    isOpen ? <div data-testid="renew-upgrade-modal">{title}</div> : null,
}));

vi.mock('@/lib/billing/environment', () => ({
  validateWebhookEnvironment: vi.fn(),
}));

vi.mock('@/lib/notifications', () => ({
  createAtelierNotification: (...args: unknown[]) => mockCreateNotification(...args),
}));

vi.mock('@/lib/subscriptionEvents', () => ({
  recordSubscriptionEvent: (...args: unknown[]) => mockRecordEvent(...args),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'payment_webhook_events') {
        return {
          insert: vi.fn().mockResolvedValue({ error: null }),
          delete: () => ({ eq: vi.fn().mockResolvedValue({ error: null }) }),
        };
      }
      if (table === 'shops') {
        const selectChain = {
          eq: () => selectChain,
          order: () => selectChain,
          limit: () => selectChain,
          maybeSingle: vi.fn().mockImplementation(async () => ({ data: mockShopRow, error: null })),
        };
        return {
          select: () => selectChain,
          update: (payload: Record<string, unknown>) => {
            mockUpdate(payload);
            return { eq: vi.fn().mockResolvedValue({ error: null }) };
          },
        };
      }
      return {};
    },
  }),
}));

function makeSignedWebhookRequest(body: Record<string, unknown>, secret: string): Request {
  const raw = JSON.stringify(body);
  const sig = crypto.createHmac('sha512', secret).update(raw).digest('hex');
  return new Request('https://app.mystitchbooks.com/api/webhooks/paystack/live', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-paystack-signature': sig,
    },
    body: raw,
  });
}

describe('Billing Past-Due Banner & 3-Day Grace Enforcement', () => {
  const originalSecret = process.env.PAYSTACK_SECRET_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PAYSTACK_SECRET_KEY = 'sk_live_test_secret_123';
    mockShopRow = null;
    mockBannerShop = null;
  });

  afterEach(() => {
    cleanup();
    if (originalSecret === undefined) {
      delete process.env.PAYSTACK_SECRET_KEY;
    } else {
      process.env.PAYSTACK_SECRET_KEY = originalSecret;
    }
  });

  it('State 1 (Rich / First Payment Failure): sets 3-day grace, notifies immediately, and renders SubscriptionPastDueBanner', async () => {
    mockShopRow = {
      id: 'shop-1',
      org_id: 'org-1',
      business_mode: 'bespoke',
      subscription_status: 'active',
      subscription_plan: 'PLN_pro_monthly',
      paystack_subscription_code: 'SUB_123',
      paystack_environment: 'live',
      grace_expires_at: null,
    };

    const req = makeSignedWebhookRequest(
      {
        event: 'invoice.payment_failed',
        data: {
          customer: { customer_code: 'CUS_123' },
          subscription: { subscription_code: 'SUB_123' },
        },
      },
      'sk_live_test_secret_123'
    );

    const res = await handlePaystackWebhook(req, 'live');
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    const updatePayload = mockUpdate.mock.calls[0][0] as {
      subscription_status: string;
      grace_expires_at: string;
    };
    expect(updatePayload.subscription_status).toBe('past_due');
    expect(updatePayload.grace_expires_at).toBeTruthy();
    expect(mockCreateNotification).toHaveBeenCalledTimes(1);

    // Mount the actual SubscriptionPastDueBanner with the updated shop state
    mockBannerShop = {
      id: 'shop-1',
      name: 'Bola Workshop',
      isPrimary: true,
      subscriptionStatus: 'past_due',
      graceExpiresAt: updatePayload.grace_expires_at,
    };

    window.sessionStorage.clear();
    render(<SubscriptionPastDueBanner />);
    expect(screen.queryByTestId('subscription-past-due-banner')).toBeNull();
    const modal = screen.getByTestId('subscription-past-due-modal');
    expect(modal.textContent).toMatch(/3 days remaining before Free plan/i);
    fireEvent.click(screen.getByRole('button', { name: /Renew Now/i }));
    await waitFor(
      () => {
        expect(screen.getByTestId('renew-upgrade-modal')).toBeTruthy();
      },
      { timeout: 5000 }
    );
    expect(screen.queryByTestId('subscription-past-due-modal')).toBeNull();

    // Closing and reopening the app (new session) shows the modal again until Cancel is clicked
    cleanup();
    window.sessionStorage.clear();
    render(<SubscriptionPastDueBanner />);
    expect(screen.getByTestId('subscription-past-due-modal')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(screen.queryByTestId('subscription-past-due-modal')).toBeNull();
  });

  it('State 2 (Sparse / Retry Failure): preserves original 3-day grace_expires_at on subsequent Paystack retries', async () => {
    const existingGrace = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
    mockShopRow = {
      id: 'shop-2',
      org_id: 'org-2',
      business_mode: 'bespoke',
      subscription_status: 'past_due',
      subscription_plan: 'PLN_pro_monthly',
      paystack_subscription_code: 'SUB_456',
      paystack_environment: 'live',
      grace_expires_at: existingGrace,
    };

    const req = makeSignedWebhookRequest(
      {
        event: 'invoice.payment_failed',
        data: {
          customer: { customer_code: 'CUS_456' },
          subscription: { subscription_code: 'SUB_456' },
        },
      },
      'sk_live_test_secret_123'
    );

    const res = await handlePaystackWebhook(req, 'live');
    expect(res.status).toBe(200);
    // Must NOT overwrite grace_expires_at or spam notifications on retry
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockCreateNotification).not.toHaveBeenCalled();
    expect(mockRecordEvent).toHaveBeenCalledTimes(1);
  });

  it('State 3 (Edge-Case / Expired Grace): revokes Pro access and returns payment_failed expiry state after 3 days', () => {
    const expiredGrace = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const expiredShop = {
      id: 'shop-3',
      subscriptionStatus: 'past_due',
      graceExpiresAt: expiredGrace,
      paystackSubscriptionCode: 'SUB_789',
    };

    expect(hasActiveProAccess(expiredShop)).toBe(false);
    const notice = getSubscriptionNoticeState(expiredShop);
    expect(notice.kind).toBe('expired');
    if (notice.kind === 'expired') {
      expect(notice.reason).toBe('payment_failed');
    }
  });
});

