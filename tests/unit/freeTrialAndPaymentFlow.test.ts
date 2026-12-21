import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('server-only', () => ({}));

// Mock Supabase Server Client & Admin Client
const mockShopRow = {
  id: 'shop-test-1',
  org_id: 'org-test-1',
  name: 'Test Workshop',
  is_primary: true,
  subscription_status: 'free',
  trial_used_at: null,
};

let currentShopDb: Record<string, any> = { ...mockShopRow };
let webhookEventsDb: { body_hash: string; event_type: string }[] = [];

const mockAdminClient = {
  from: (table: string) => {
    let targetId: string | null = null;
    let targetIds: string[] | null = null;
    let updatePayload: Record<string, unknown> | null = null;

    const builder: any = {
      select: () => builder,
      eq: (col: string, val: unknown) => {
        if (col === 'id') targetId = String(val);
        if (col === 'org_id') builder.orgIdFilter = val;
        if (col === 'is_primary') builder.isPrimaryFilter = val;
        return builder;
      },
      in: (col: string, vals: string[]) => {
        if (col === 'id') targetIds = vals;
        return builder;
      },
      maybeSingle: async () => {
        if (table === 'shops') {
          if (targetId === 'shop-unrelated-999') {
            return { data: { id: 'shop-unrelated-999', org_id: 'org-unrelated-999' }, error: null };
          }
          return { data: currentShopDb, error: null };
        }
        return { data: null, error: null };
      },
      single: async () => {
        if (table === 'shops') {
          if (targetId === 'shop-unrelated-999') {
            return { data: { id: 'shop-unrelated-999', org_id: 'org-unrelated-999' }, error: null };
          }
          return { data: currentShopDb, error: null };
        }
        return { data: null, error: null };
      },
      insert: async (payload: any) => {
        if (table === 'payment_webhook_events') {
          const exists = webhookEventsDb.some((e) => e.body_hash === payload.body_hash);
          if (exists) {
            return { error: { code: '23505', message: 'duplicate key' } };
          }
          webhookEventsDb.push(payload);
          return { error: null };
        }
        return { error: null };
      },
      update: (payload: any) => {
        updatePayload = payload;
        return builder;
      },
      delete: () => builder,
    };

    // Override promise resolution on builder for update
    builder.then = (resolve: (v: any) => any) => {
      if (updatePayload && table === 'shops') {
        Object.assign(currentShopDb, updatePayload);
      }
      resolve({ data: currentShopDb, error: null });
    };

    return builder;
  },
};

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => mockAdminClient,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: { id: 'user-test-1', email: 'test@example.com' } },
        error: null,
      }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => {
            if (table === 'profiles') {
              return { data: { shop_id: 'shop-test-1', org_id: 'org-test-1', role: 'OrgAdmin' }, error: null };
            }
            if (table === 'shops') {
              return { data: currentShopDb, error: null };
            }
            return { data: null, error: null };
          },
        }),
      }),
    }),
  }),
}));

vi.mock('@/lib/paystackRefund', () => ({
  refundTrialChargeOnce: vi.fn().mockResolvedValue({ ok: true, status: 'processing' }),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ allowed: true }),
}));

import { confirmFreeTrial, confirmSubscriptionPayment } from '@/app/actions/payments';
import { checkOrderQuota } from '@/lib/subscription';

describe('Free Trial and Subscription Confirmation Flow', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    process.env.BILLING_ENV = 'test';
    process.env.DATABASE_ENV = 'staging';
    process.env.PAYSTACK_SECRET_KEY = 'sk_test_mock_12345';
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://atmtzcimmdzfzkixiiyl.supabase.co';
    process.env.SUPABASE_SECRET_KEY = 'sb_secret_mock_12345';
    currentShopDb = { ...mockShopRow, subscription_status: 'free' };
    webhookEventsDb = [];

    // Mock global fetch for Paystack verify + subscription scheduling
    global.fetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes('/transaction/verify/')) {
        return {
          ok: true,
          json: async () => ({
            status: true,
            data: {
              status: 'success',
              amount: 5000,
              currency: 'NGN',
              customer: { customer_code: 'CUS_test_123' },
              authorization: {
                authorization_code: 'AUTH_test_abc123',
                reusable: false, // In test mode, reusable may be false
              },
              metadata: {
                shop_id: 'shop-test-1',
                user_id: 'user-test-1',
                trial: true,
                trial_plan_code: 'PLN_testmonthly123',
              },
            },
          }),
        };
      }
      if (url.includes('/subscription?customer=')) {
        return { ok: true, json: async () => ({ status: true, data: [] }) };
      }
      if (url.endsWith('/subscription') && init?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({
            status: true,
            data: { subscription_code: 'SUB_sched_123', next_payment_date: new Date(Date.now() + 30 * 86400000).toISOString() },
          }),
        };
      }
      return { ok: true, json: async () => ({ status: true }) };
    }) as any;
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  it('successfully activates free trial in test mode even if reusable is false', async () => {
    const result = await confirmFreeTrial('REF_TRIAL_123');
    expect(result.success).toBe(true);
    expect(result.trialEndsAt).toBeDefined();

    // Verify DB updated to trialing
    expect(currentShopDb.subscription_status).toBe('trialing');
    expect(currentShopDb.is_primary).toBe(true);
    expect(currentShopDb.paystack_authorization_code).toBe('AUTH_test_abc123');

    // Verify checkOrderQuota gives unlimited orders immediately
    const quota = await checkOrderQuota(mockAdminClient as any, 'shop-test-1');
    expect(quota.allowed).toBe(true);
    expect(quota.limit).toBeNull();
  });

  it('successfully activates paid subscription and updates shop to active', async () => {
    // Mock Paystack verify response for subscription payment
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/transaction/verify/')) {
        return {
          ok: true,
          json: async () => ({
            status: true,
            data: {
              status: 'success',
              amount: 269900,
              currency: 'NGN',
              customer: { customer_code: 'CUS_paid_456' },
              plan: { plan_code: 'PLN_testpaidmonthly123' },
              metadata: {
                shop_id: 'shop-test-1',
                user_id: 'user-test-1',
                interval: 'monthly',
              },
            },
          }),
        };
      }
      if (url.includes('/subscription?customer=')) {
        return { ok: true, json: async () => ({ status: true, data: [] }) };
      }
      return { ok: true, json: async () => ({ status: true }) };
    }) as any;

    const result = await confirmSubscriptionPayment('REF_PAID_789');
    expect(result.success).toBe(true);

    // Verify DB updated to active
    expect(currentShopDb.subscription_status).toBe('active');
    expect(currentShopDb.subscription_plan).toBe('PLN_testpaidmonthly123');

    // Verify checkOrderQuota is unlimited
    const quota = await checkOrderQuota(mockAdminClient as any, 'shop-test-1');
    expect(quota.allowed).toBe(true);
    expect(quota.limit).toBeNull();
  });

  it('rejects confirmation if payment belongs to a completely different workshop', async () => {
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/transaction/verify/')) {
        return {
          ok: true,
          json: async () => ({
            status: true,
            data: {
              status: 'success',
              customer: { customer_code: 'CUS_wrong' },
              authorization: { authorization_code: 'AUTH_WRONG' },
              metadata: {
                shop_id: 'shop-unrelated-999',
                trial: true,
              },
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ status: true }) };
    }) as any;

    const wrongShopRes = await confirmFreeTrial('REF_WRONG_SHOP');
    expect(wrongShopRes.success).toBe(false);
    expect(wrongShopRes.error).toContain('Payment does not belong to this workshop');
  });

  it('rejects failed Paystack transactions without ever activating the 30-day free trial', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        status: true,
        data: {
          status: 'failed',
          amount: 5000,
          currency: 'NGN',
          metadata: { shop_id: 'shop-test-1', trial: true },
        },
      }),
    }) as any;

    const failedRes = await confirmFreeTrial('REF_FAILED_CARD');
    expect(failedRes.success).toBe(false);
    expect(failedRes.error).toContain('Your 30-day free trial was not activated');
    expect(currentShopDb.subscription_status).toBe('free');
    expect(currentShopDb.trial_used_at).toBeNull();
  });

  it('returns success without false error when Paystack returns reversed after webhook already activated trialing', async () => {
    const futureTrialEnd = new Date(Date.now() + 29 * 24 * 60 * 60 * 1000).toISOString();
    currentShopDb.subscription_status = 'trialing';
    currentShopDb.trial_ends_at = futureTrialEnd;

    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        status: true,
        data: {
          status: 'reversed',
          amount: 5000,
          currency: 'NGN',
          metadata: { shop_id: 'shop-test-1', trial: true },
        },
      }),
    }) as any;

    const res = await confirmFreeTrial('REF_WEBHOOK_ALREADY_ACTIVATED');
    expect(res.success).toBe(true);
    expect(res.trialEndsAt).toBe(futureTrialEnd);
  });
});
