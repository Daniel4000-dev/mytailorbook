import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('server-only', () => ({}));

let mockShopRow: Record<string, unknown> = {
  name: 'Test Workshop',
  subscription_status: 'active',
  paystack_subscription_code: 'SUB_active_123',
  paystack_customer_code: 'CUS_123',
};

const mockDeleteShop = vi.fn().mockResolvedValue({ error: null });
const mockDeleteAuthUser = vi.fn().mockResolvedValue({ error: null });

const mockAdminClient = {
  from: (table: string) => ({
    select: () => ({
      eq: () => ({
        single: async () => {
          if (table === 'profiles') {
            return { data: { shop_id: 'shop-1', role: 'OrgAdmin', name: 'Owner User' }, error: null };
          }
          if (table === 'shops') {
            return { data: mockShopRow, error: null };
          }
          return { data: null, error: null };
        },
        then: (resolve: (v: unknown) => unknown) => {
          if (table === 'profiles') {
            return resolve({ data: [{ id: 'user-1' }], error: null });
          }
          return resolve({ data: [], error: null });
        },
      }),
    }),
    delete: () => ({
      eq: () => mockDeleteShop(),
    }),
    insert: async () => ({ error: null }),
  }),
  storage: {
    from: () => ({
      list: async () => ({ data: [], error: null }),
      remove: async () => ({ error: null }),
    }),
  },
  auth: {
    admin: {
      deleteUser: (...args: unknown[]) => mockDeleteAuthUser(...args),
    },
  },
};

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => mockAdminClient,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: { id: 'user-1', email: 'owner@example.com' } },
        error: null,
      }),
    },
  }),
}));

vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn().mockResolvedValue(undefined),
}));

import { deleteOwnShopAction } from '@/app/actions';

describe('deleteOwnShopAction Paystack Subscription Cleanup', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, PAYSTACK_SECRET_KEY: 'sk_test_12345' };
    mockShopRow = {
      name: 'Test Workshop',
      subscription_status: 'active',
      paystack_subscription_code: 'SUB_active_123',
      paystack_customer_code: 'CUS_123',
    };
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  it('cancels the active Paystack subscription before deleting the shop and auth user', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes('/subscription/SUB_active_123')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: true,
            data: { status: 'active', email_token: 'tok_abc123' },
          }),
        };
      }
      if (url.includes('/subscription/disable') && init?.method === 'POST') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ status: true, message: 'Subscription disabled successfully' }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ status: true }) };
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await deleteOwnShopAction();

    expect(result.error).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.paystack.co/subscription/disable',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ code: 'SUB_active_123', token: 'tok_abc123' }),
      })
    );
    expect(mockDeleteShop).toHaveBeenCalledTimes(1);
    expect(mockDeleteAuthUser).toHaveBeenCalledWith('user-1');
  });

  it('aborts shop deletion if Paystack subscription cannot be disabled so the user is never orphaned and billed forever', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/subscription/SUB_active_123')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: true,
            data: { status: 'active', email_token: 'tok_abc123' },
          }),
        };
      }
      if (url.includes('/subscription/disable')) {
        return {
          ok: false,
          status: 500,
          json: async () => ({ status: false, message: 'Paystack internal error' }),
        };
      }
      return { ok: false, status: 500, json: async () => ({ status: false }) };
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await deleteOwnShopAction();

    expect(result.error).toContain('cancel your active Paystack subscription');
    expect(mockDeleteShop).not.toHaveBeenCalled();
    expect(mockDeleteAuthUser).not.toHaveBeenCalled();
  });

  it('deletes a free shop cleanly without calling Paystack', async () => {
    mockShopRow = {
      name: 'Free Workshop',
      subscription_status: 'free',
      paystack_subscription_code: null,
      paystack_customer_code: null,
    };
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await deleteOwnShopAction();

    expect(result.error).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockDeleteShop).toHaveBeenCalledTimes(1);
    expect(mockDeleteAuthUser).toHaveBeenCalledWith('user-1');
  });
});

