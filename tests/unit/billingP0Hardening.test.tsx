import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import crypto from 'crypto';

vi.mock('server-only', () => ({}));

const mockAdminFrom = vi.fn();
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (...args: unknown[]) => mockAdminFrom(...args),
  }),
}));

vi.mock('@/lib/notifications', () => ({
  createAtelierNotification: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/subscriptionEvents', () => ({
  recordSubscriptionEvent: vi.fn().mockResolvedValue(undefined),
}));

import { hasActiveProAccess } from '@/lib/subscription';
import { findExistingPaystackSubscription } from '@/lib/billing/paystackHelpers';
import { refundTrialChargeOnce } from '@/lib/paystackRefund';
import {
  PRODUCTION_SUPABASE_PROJECT_REF,
  STAGING_SUPABASE_PROJECT_REF,
  validateWebhookEnvironment,
} from '@/lib/billing/environment';
import {
  hashTrialIdentifier,
  hasUsedTrialInHistory,
  recordTrialHistory,
} from '@/lib/billing/trialHistory';
import { activateTrialFromVerifiedTransaction } from '@/lib/billing/trialAndResume';
import { handlePaystackWebhook } from '@/lib/billing/webhookHandler';
import { GET as getSubscriptionGrace } from '@/app/api/cron/subscription-grace/route';
import { GET as getCleanupStylePhotos } from '@/app/api/cron/cleanup-style-photos/route';
import type { NextRequest } from 'next/server';

const originalEnv = { ...process.env };
const originalFetch = global.fetch;

const STAGING_SUPABASE_URL = `https://${STAGING_SUPABASE_PROJECT_REF}.supabase.co`;
const PROD_SUPABASE_URL = `https://${PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co`;

function makeChainableQuery(result: { data?: unknown; error?: unknown }) {
  const chain: Record<string, unknown> = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    neq: vi.fn(() => chain),
    in: vi.fn(() => chain),
    or: vi.fn(() => chain),
    is: vi.fn(() => chain),
    not: vi.fn(() => chain),
    gt: vi.fn(() => chain),
    lte: vi.fn(() => chain),
    limit: vi.fn(() => Promise.resolve(result)),
    single: vi.fn(() => Promise.resolve(result)),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    then: (resolve: (value: unknown) => void, reject?: (err: unknown) => void) =>
      Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env = { ...originalEnv };
});

afterEach(() => {
  process.env = { ...originalEnv };
  global.fetch = originalFetch;
});

function buildSignedWebhookRequest(payload: unknown, secret: string): Request {
  const body = JSON.stringify(payload);
  const sig = crypto.createHmac('sha512', secret).update(body).digest('hex');
  return new Request('https://app.mystitchbooks.com/api/webhooks/paystack', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-paystack-signature': sig,
    },
    body,
  });
}

describe('Billing P0 Hardening', () => {
  describe('C10: hasActiveProAccess fails closed on past_due without grace_expires_at', () => {
    it('grants access during rich valid grace window', () => {
      const future = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
      expect(
        hasActiveProAccess({
          subscription_status: 'past_due',
          grace_expires_at: future,
        })
      ).toBe(true);
    });

    it('denies access for sparse past_due record with null grace_expires_at', () => {
      expect(
        hasActiveProAccess({
          subscription_status: 'past_due',
          grace_expires_at: null,
        })
      ).toBe(false);
    });

    it('denies access for expired past_due record', () => {
      const past = new Date(Date.now() - 60_000).toISOString();
      expect(
        hasActiveProAccess({
          subscription_status: 'past_due',
          grace_expires_at: past,
        })
      ).toBe(false);
    });

    it('denies access for canceled active record whose current_period_end has passed', () => {
      const past = new Date(Date.now() - 60_000).toISOString();
      expect(
        hasActiveProAccess({
          subscription_status: 'active',
          paystack_subscription_code: null,
          current_period_end: past,
        })
      ).toBe(false);
    });
  });

  describe('C2: findExistingPaystackSubscription strictly matches customer_code', () => {
    it('returns matching active subscription when customer_code matches (rich data)', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          status: true,
          data: [
            {
              subscription_code: 'SUB_OTHER',
              status: 'active',
              customer: { customer_code: 'CUS_WRONG' },
              plan: { plan_code: 'PLN_PRO_123' },
            },
            {
              subscription_code: 'SUB_MINE',
              status: 'active',
              customer: { customer_code: 'CUS_TARGET' },
              plan: { plan_code: 'PLN_PRO_123' },
            },
          ],
        }),
      }) as unknown as typeof fetch;

      const found = await findExistingPaystackSubscription('CUS_TARGET', 'PLN_PRO_123', 'sk_test_123');
      expect(found?.subscription_code).toBe('SUB_MINE');
    });

    it('returns null when Paystack returns only other customers or sparse missing customer objects', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          status: true,
          data: [
            {
              subscription_code: 'SUB_WRONG_CUST',
              status: 'active',
              customer: { customer_code: 'CUS_OTHER' },
              plan: { plan_code: 'PLN_PRO_123' },
            },
            {
              subscription_code: 'SUB_SPARSE_NO_CUST',
              status: 'active',
              plan: { plan_code: 'PLN_PRO_123' },
            },
          ],
        }),
      }) as unknown as typeof fetch;

      const found = await findExistingPaystackSubscription('CUS_TARGET', 'PLN_PRO_123', 'sk_test_123');
      expect(found).toBeNull();
    });
  });

  describe('H4: refundTrialChargeOnce matches exact transaction reference', () => {
    it('ignores unrelated refund at data[0] and creates a real refund for target reference', async () => {
      process.env.PAYSTACK_SECRET_KEY = 'sk_test_abc';

      const fetchMock = vi
        .fn()
        // First call: GET /refund?reference=REF_TARGET returns an unrelated refund at index 0
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            status: true,
            data: [
              {
                id: 999,
                status: 'processed',
                transaction_reference: 'REF_UNRELATED_SHOP',
              },
            ],
          }),
        })
        // Second call: POST /refund issues the actual refund
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            status: true,
            data: { id: 1001, status: 'pending' },
          }),
        });
      global.fetch = fetchMock as unknown as typeof fetch;

      const admin = {
        from: vi.fn((table: string) => {
          if (table === 'payment_webhook_events') {
            return {
              insert: vi.fn().mockResolvedValue({ error: null }),
              delete: vi.fn(() => makeChainableQuery({ error: null })),
            };
          }
          return {
            update: vi.fn(() => makeChainableQuery({ error: null })),
          };
        }),
      } as unknown as Parameters<typeof refundTrialChargeOnce>[0];

      const res = await refundTrialChargeOnce(admin, 'REF_TARGET', 'shop-1');
      expect(res.ok).toBe(true);
      expect(res.status).toBe('processing');
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('returns already_refunded when exact transaction_reference matches', async () => {
      process.env.PAYSTACK_SECRET_KEY = 'sk_test_abc';

      const fetchMock = vi.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: true,
          data: [
            {
              id: 777,
              status: 'processed',
              transaction_reference: 'REF_EXACT',
            },
          ],
        }),
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      const admin = {
        from: vi.fn((table: string) => {
          if (table === 'payment_webhook_events') {
            return {
              insert: vi.fn().mockResolvedValue({ error: null }),
              delete: vi.fn(() => makeChainableQuery({ error: null })),
            };
          }
          return {
            update: vi.fn(() => makeChainableQuery({ error: null })),
          };
        }),
      } as unknown as Parameters<typeof refundTrialChargeOnce>[0];

      const res = await refundTrialChargeOnce(admin, 'REF_EXACT', 'shop-2');
      expect(res.ok).toBe(true);
      expect(res.status).toBe('processed');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('P1: validateWebhookEnvironment enforces key prefix vs mode', () => {
    it('accepts sk_live_ in live mode and sk_test_ in test mode', () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = PROD_SUPABASE_URL;
      process.env.DATABASE_ENV = 'production';
      process.env.BILLING_ENV = 'live';
      process.env.PAYSTACK_SECRET_KEY = 'sk_live_valid_key';
      expect(() => validateWebhookEnvironment('live')).not.toThrow();

      process.env.NEXT_PUBLIC_SUPABASE_URL = STAGING_SUPABASE_URL;
      process.env.DATABASE_ENV = 'staging';
      process.env.BILLING_ENV = 'test';
      process.env.PAYSTACK_SECRET_KEY = 'sk_test_valid_key';
      expect(() => validateWebhookEnvironment('test')).not.toThrow();
    });

    it('throws when sk_test_ is configured in live mode or sk_live_ in test mode', () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = PROD_SUPABASE_URL;
      process.env.DATABASE_ENV = 'production';
      process.env.BILLING_ENV = 'live';
      process.env.PAYSTACK_SECRET_KEY = 'sk_test_wrong_env';
      expect(() => validateWebhookEnvironment('live')).toThrow(/sk_live_/);

      process.env.NEXT_PUBLIC_SUPABASE_URL = STAGING_SUPABASE_URL;
      process.env.DATABASE_ENV = 'staging';
      process.env.BILLING_ENV = 'test';
      process.env.PAYSTACK_SECRET_KEY = 'sk_live_wrong_env';
      expect(() => validateWebhookEnvironment('test')).toThrow(/sk_test_/);
    });
  });

  describe('H5: trial_history SHA-256 anti-trial-farming', () => {
    it('normalizes email case/whitespace, +aliases, and Gmail dots deterministically', () => {
      expect(hashTrialIdentifier('  Owner@Example.COM ')).toBe(
        hashTrialIdentifier('owner@example.com')
      );
      expect(hashTrialIdentifier('t.a.i.l.o.r+trial2@googlemail.com')).toBe(
        hashTrialIdentifier('tailor@gmail.com')
      );
      expect(hashTrialIdentifier('shop+promo@mydomain.ng')).toBe(
        hashTrialIdentifier('shop@mydomain.ng')
      );
      expect(hashTrialIdentifier('')).toBeNull();
      expect(hashTrialIdentifier(null)).toBeNull();
    });

    it('detects prior trial by email hash and gracefully handles missing table (42P01)', async () => {
      const hitAdmin = {
        from: vi.fn(() => makeChainableQuery({ data: [{ id: 'hist-1', shop_id: 'old-shop' }], error: null })),
      } as unknown as Parameters<typeof hasUsedTrialInHistory>[0];

      const hit = await hasUsedTrialInHistory(hitAdmin, { email: 'repeat@example.com' });
      expect(hit).toBe(true);

      const missingTableAdmin = {
        from: vi.fn(() => ({
          ...makeChainableQuery({ data: null, error: { code: '42P01' } }),
          insert: vi.fn().mockResolvedValue({ error: { code: '42P01' } }),
        })),
      } as unknown as Parameters<typeof hasUsedTrialInHistory>[0];

      const miss = await hasUsedTrialInHistory(missingTableAdmin, { email: 'new@example.com' });
      expect(miss).toBe(false);
      await expect(
        recordTrialHistory(missingTableAdmin, { email: 'new@example.com', shopId: 's1' })
      ).resolves.toBeUndefined();
    });

    it('blocks repeat trial activation when shop already has trial_used_at', async () => {
      process.env.PAYSTACK_SECRET_KEY = 'sk_test_123';
      process.env.BILLING_ENV = 'test';

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ status: true, data: { id: 1, status: 'pending' } }),
      }) as unknown as typeof fetch;

      const admin = {
        from: vi.fn((table: string) => {
          if (table === 'payment_webhook_events') {
            return {
              insert: vi.fn().mockResolvedValue({ error: null }),
              delete: vi.fn(() => makeChainableQuery({ error: null })),
            };
          }
          if (table === 'shops') {
            return {
              ...makeChainableQuery({
                data: {
                  subscription_status: 'free',
                  trial_used_at: '2026-01-01T00:00:00Z',
                  trial_ends_at: null,
                  paystack_subscription_code: null,
                },
                error: null,
              }),
              update: vi.fn(() => makeChainableQuery({ error: null })),
            };
          }
          return makeChainableQuery({ data: [], error: null });
        }),
      } as unknown as Parameters<typeof activateTrialFromVerifiedTransaction>[0]['admin'];

      await expect(
        activateTrialFromVerifiedTransaction({
          admin,
          shopIdsToUpdate: ['shop-1'],
          primaryShopId: 'shop-1',
          reference: 'REF_REPEAT',
          amountKobo: 5000,
          currency: 'NGN',
          customerCode: 'CUS_123',
          customerEmail: 'tailor@example.com',
          authorization: { authorization_code: 'AUTH_123', reusable: true, signature: 'SIG_1' },
          trialPlanCode: 'PLN_validplan12345',
          interval: 'monthly',
          businessMode: 'bespoke',
        })
      ).rejects.toThrow(/already used its 30-day free trial/i);
    });
  });

  describe('C1, C11, H3, H10: handlePaystackWebhook hardening', () => {
    const TEST_SECRET = 'sk_test_webhook_secret';

    beforeEach(() => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = STAGING_SUPABASE_URL;
      process.env.DATABASE_ENV = 'staging';
      process.env.BILLING_ENV = 'test';
      process.env.PAYSTACK_SECRET_KEY = TEST_SECRET;
    });

    it('C11: revokes access and disables Paystack subscription on charge.dispute.create', async () => {
      const updatedPayloads: Record<string, unknown>[] = [];
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ status: true, data: { email_token: 'tok_123' } }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ status: true }),
        }) as unknown as typeof fetch;

      mockAdminFrom.mockImplementation((table: string) => {
        if (table === 'payment_webhook_events') {
          return {
            insert: vi.fn().mockResolvedValue({ error: null }),
            delete: vi.fn(() => makeChainableQuery({ error: null })),
          };
        }
        if (table === 'shops') {
          return {
            ...makeChainableQuery({
              data: { id: 'shop-dispute', paystack_subscription_code: 'SUB_DISP_1' },
              error: null,
            }),
            update: vi.fn((payload: Record<string, unknown>) => {
              updatedPayloads.push(payload);
              return makeChainableQuery({ error: null });
            }),
          };
        }
        return makeChainableQuery({ data: null, error: null });
      });

      const req = buildSignedWebhookRequest(
        {
          event: 'charge.dispute.create',
          data: {
            amount: 269900,
            transaction: {
              reference: 'REF_DISP',
              customer: { customer_code: 'CUS_DISP' },
            },
          },
        },
        TEST_SECRET
      );

      const res = await handlePaystackWebhook(req, 'test');
      expect(res.status).toBe(200);
      expect(updatedPayloads.some((p) => p.subscription_status === 'free')).toBe(true);
    });

    it('C11: refund.processed > 5000 kobo revokes paid access while <= 5000 kobo only marks trial_refund_status', async () => {
      const updatedPayloads: Record<string, unknown>[] = [];
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ status: true, data: { email_token: 'tok' } }),
      }) as unknown as typeof fetch;

      mockAdminFrom.mockImplementation((table: string) => {
        if (table === 'payment_webhook_events') {
          return {
            insert: vi.fn().mockResolvedValue({ error: null }),
            delete: vi.fn(() => makeChainableQuery({ error: null })),
          };
        }
        if (table === 'shops') {
          return {
            ...makeChainableQuery({
              data: { id: 'shop-ref', paystack_subscription_code: 'SUB_REF_1' },
              error: null,
            }),
            update: vi.fn((payload: Record<string, unknown>) => {
              updatedPayloads.push(payload);
              return makeChainableQuery({ error: null });
            }),
          };
        }
        return makeChainableQuery({ data: null, error: null });
      });

      // Full subscription refund (269900 kobo)
      const fullRefundReq = buildSignedWebhookRequest(
        {
          event: 'refund.processed',
          data: {
            amount: 269900,
            transaction_reference: 'REF_PAID_1',
            customer: { customer_code: 'CUS_REF' },
          },
        },
        TEST_SECRET
      );
      const res1 = await handlePaystackWebhook(fullRefundReq, 'test');
      expect(res1.status).toBe(200);
      expect(updatedPayloads.some((p) => p.subscription_status === 'free')).toBe(true);

      // Nominal 50 NGN trial refund (5000 kobo) should NOT revoke access
      updatedPayloads.length = 0;
      const trialRefundReq = buildSignedWebhookRequest(
        {
          event: 'refund.processed',
          data: {
            amount: 5000,
            transaction_reference: 'REF_TRIAL_50',
            customer: { customer_code: 'CUS_REF' },
          },
        },
        TEST_SECRET
      );
      const res2 = await handlePaystackWebhook(trialRefundReq, 'test');
      expect(res2.status).toBe(200);
      expect(updatedPayloads.some((p) => p.subscription_status === 'free')).toBe(false);
      expect(updatedPayloads.some((p) => p.trial_refund_status === 'processed')).toBe(true);
    });

    it('H3: cleans up both bodyHash and paystack_ref dedupe rows when charge.success DB update fails', async () => {
      const deletedHashes: string[] = [];

      mockAdminFrom.mockImplementation((table: string) => {
        if (table === 'payment_webhook_events') {
          return {
            insert: vi.fn().mockResolvedValue({ error: null }),
            delete: vi.fn(() => ({
              eq: vi.fn((_col: string, val: string) => {
                deletedHashes.push(val);
                return Promise.resolve({ error: null });
              }),
            })),
          };
        }
        if (table === 'shops') {
          return {
            ...makeChainableQuery({
              data: {
                id: 'shop-err',
                business_mode: 'bespoke',
                paystack_subscription_code: 'SUB_1',
                subscription_plan: 'PLN_PRO',
              },
              error: null,
            }),
            update: vi.fn(() => makeChainableQuery({ error: { message: 'DB timeout' } })),
          };
        }
        return makeChainableQuery({ data: null, error: null });
      });

      const req = buildSignedWebhookRequest(
        {
          event: 'charge.success',
          data: {
            reference: 'REF_FAIL_DB',
            amount: 269900,
            currency: 'NGN',
            customer: { customer_code: 'CUS_ERR', email: 'err@example.com' },
            plan: { plan_code: 'PLN_PRO_VALID' },
            metadata: { shop_id: 'shop-err', interval: 'monthly', tier_level: 'pro' },
          },
        },
        TEST_SECRET
      );

      const res = await handlePaystackWebhook(req, 'test');
      expect(res.status).toBe(500);
      expect(deletedHashes).toContain('paystack_ref:REF_FAIL_DB');
      expect(deletedHashes.length).toBe(2);
    });

    it('H10: marks trial_canceled_at when subscription.disable fires for a trialing shop', async () => {
      const updatedPayloads: Record<string, unknown>[] = [];

      mockAdminFrom.mockImplementation((table: string) => {
        if (table === 'payment_webhook_events') {
          return {
            insert: vi.fn().mockResolvedValue({ error: null }),
            delete: vi.fn(() => makeChainableQuery({ error: null })),
          };
        }
        if (table === 'shops') {
          return {
            ...makeChainableQuery({
              data: {
                id: 'shop-trial',
                subscription_status: 'trialing',
                paystack_subscription_code: 'SUB_TRIAL_1',
              },
              error: null,
            }),
            update: vi.fn((payload: Record<string, unknown>) => {
              updatedPayloads.push(payload);
              return makeChainableQuery({ error: null });
            }),
          };
        }
        return makeChainableQuery({ data: null, error: null });
      });

      const req = buildSignedWebhookRequest(
        {
          event: 'subscription.disable',
          data: {
            subscription_code: 'SUB_TRIAL_1',
            customer: { customer_code: 'CUS_TRIAL' },
          },
        },
        TEST_SECRET
      );

      const res = await handlePaystackWebhook(req, 'test');
      expect(res.status).toBe(200);
      expect(updatedPayloads.some((p) => typeof p.trial_canceled_at === 'string')).toBe(true);
    });
  });

  describe('H1: Cron routes fail closed when CRON_SECRET is unset', () => {
    it('rejects Bearer undefined on both subscription-grace and cleanup-style-photos', async () => {
      delete process.env.CRON_SECRET;
      process.env.VERCEL_ENV = 'production';
      process.env.NEXT_PUBLIC_SUPABASE_URL = PROD_SUPABASE_URL;
      process.env.DATABASE_ENV = 'production';
      process.env.BILLING_ENV = 'live';
      process.env.PAYSTACK_SECRET_KEY = 'sk_live_123';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-secret-prod';

      const req1 = new Request('https://app.mystitchbooks.com/api/cron/subscription-grace', {
        headers: { authorization: 'Bearer undefined' },
      }) as unknown as NextRequest;
      const res1 = await getSubscriptionGrace(req1);
      expect(res1.status).toBe(500);

      const req2 = new Request('https://app.mystitchbooks.com/api/cron/cleanup-style-photos', {
        headers: { authorization: 'Bearer undefined' },
      }) as unknown as NextRequest;
      const res2 = await getCleanupStylePhotos(req2);
      expect(res2.status).toBe(500);
    });
  });
});
