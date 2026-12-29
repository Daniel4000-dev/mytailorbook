// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { canViewCustomerContact, redactCustomerContact, type Customer } from '@/lib/types';

vi.mock('server-only', () => ({}));

let mockCallerUid = 'staff-tailor-1';
const MOCK_SHOP_ROW = {
  id: 'shop-1',
  org_id: 'org-1',
  name: 'Kano Royal Bespoke',
  owner_id: 'owner-1',
  is_primary: true,
  subscription_status: 'active',
  created_at: '2026-01-01T00:00:00Z',
};

const MOCK_CUSTOMERS_ROWS = [
  {
    id: 'cust-with-order',
    shop_id: 'shop-1',
    org_id: 'org-1',
    full_name: 'Chief Emeka',
    whatsapp_number: '+2348012345678',
    gender: 'male',
    measurements: { chest: 42, waist: 36 },
    created_at: '2026-02-01T00:00:00Z',
  },
  {
    id: 'cust-no-order',
    shop_id: 'shop-1',
    org_id: 'org-1',
    full_name: 'VIP Unordered Client',
    whatsapp_number: '+2348099998888',
    gender: 'female',
    measurements: { bust: 38 },
    created_at: '2026-02-02T00:00:00Z',
  },
];

const MOCK_ORDERS_ROWS = [
  {
    id: 'ord-1',
    shop_id: 'shop-1',
    org_id: 'org-1',
    customer_id: 'cust-with-order',
    customer_name: 'Chief Emeka',
    order_details: 'Senator Suit',
    status: 'Sewing',
    total_bill: 45000,
    deposit_paid: 20000,
    due_date: '2026-12-30',
    priority: 'normal',
    created_at: '2026-12-20T00:00:00Z',
    updated_at: '2026-12-20T00:00:00Z',
  },
];

const MOCK_PROFILES_ROWS = [
  { id: 'owner-1', shop_id: 'shop-1', org_id: 'org-1', name: 'Master Owner', email: 'owner@shop.ng', role: 'OrgAdmin', craft_role: null, active: true, created_at: '2026-01-01T00:00:00Z' },
  { id: 'front-desk-1', shop_id: 'shop-1', org_id: 'org-1', name: 'Ada Reception', email: 'ada@shop.ng', role: 'Staff', craft_role: 'front_desk', active: true, created_at: '2026-01-02T00:00:00Z' },
  { id: 'staff-tailor-1', shop_id: 'shop-1', org_id: 'org-1', name: 'Ibrahim Tailor', email: 'ibrahim@shop.ng', role: 'Staff', craft_role: 'tailor', active: true, created_at: '2026-01-03T00:00:00Z' },
  { id: 'accountant-1', shop_id: 'shop-1', org_id: 'org-1', name: 'Ngozi Accountant', email: 'ngozi@shop.ng', role: 'Accountant', craft_role: null, active: true, created_at: '2026-01-04T00:00:00Z' },
];

function makeQueryBuilder(table: string) {
  const resultForTable = () => {
    if (table === 'shops') return { data: MOCK_SHOP_ROW, error: null };
    if (table === 'customers') return { data: MOCK_CUSTOMERS_ROWS, error: null };
    if (table === 'orders') return { data: MOCK_ORDERS_ROWS, error: null };
    if (table === 'profiles') return { data: MOCK_PROFILES_ROWS, error: null };
    return { data: [], error: null };
  };

  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: () => chain,
    or: () => chain,
    order: () => chain,
    limit: () => chain,
    single: async () => resultForTable(),
    maybeSingle: async () => {
      if (table === 'profiles') {
        const match = MOCK_PROFILES_ROWS.find((p) => p.id === mockCallerUid) || null;
        return { data: match, error: null };
      }
      return { data: null, error: null };
    },
    then: (resolve: (val: unknown) => unknown) => resolve(resultForTable()),
  };
  return chain;
}

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: mockCallerUid ? { id: mockCallerUid } : null },
        error: null,
      }),
    },
    from: (table: string) => makeQueryBuilder(table),
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({}),
}));

import { getShopBundle, getCustomersPage } from '@/app/actions';

describe('Staff Customer Privacy & Anti-Leakage Enforcement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    mockCallerUid = 'staff-tailor-1';
  });

  it('canViewCustomerContact grants access strictly to Owners, Branch Managers, and Front Desk staff', () => {
    expect(canViewCustomerContact('OrgAdmin')).toBe(true);
    expect(canViewCustomerContact('BranchManager')).toBe(true);
    expect(canViewCustomerContact('Staff', 'front_desk')).toBe(true);

    expect(canViewCustomerContact('Staff', 'cutter')).toBe(false);
    expect(canViewCustomerContact('Staff', 'tailor')).toBe(false);
    expect(canViewCustomerContact('Staff', 'embroiderer')).toBe(false);
    expect(canViewCustomerContact('Staff', 'finisher')).toBe(false);
    expect(canViewCustomerContact('Staff', 'apprentice')).toBe(false);
    expect(canViewCustomerContact('Staff', undefined)).toBe(false);
    expect(canViewCustomerContact('Accountant')).toBe(false);
    expect(canViewCustomerContact(undefined)).toBe(false);
  });

  it('redactCustomerContact strips whatsappNumber while preserving measurements and profile fields needed for sewing', () => {
    const richCustomer: Customer = {
      id: 'cust-1',
      shopId: 'shop-1',
      fullName: 'Chief Emeka',
      whatsappNumber: '+2348012345678',
      gender: 'male',
      measurements: { chest: 42, waist: 36 },
      createdAt: '2026-01-01T00:00:00Z',
    };
    const redacted = redactCustomerContact(richCustomer);
    expect(redacted.whatsappNumber).toBe('');
    expect(redacted.fullName).toBe('Chief Emeka');
    expect(redacted.measurements).toEqual({ chest: 42, waist: 36 });
  });

  it('State 1 (Rich Data / Owner & Front Desk): getShopBundle returns full org directory with phone numbers', async () => {
    mockCallerUid = 'owner-1';
    const ownerBundle = await getShopBundle('shop-1', 'org-1');
    expect(ownerBundle.customers).toHaveLength(2);
    expect(ownerBundle.customers[0].whatsappNumber).toBe('+2348012345678');

    mockCallerUid = 'front-desk-1';
    const frontDeskBundle = await getShopBundle('shop-1', 'org-1');
    expect(frontDeskBundle.customers).toHaveLength(2);
    expect(frontDeskBundle.customers[0].whatsappNumber).toBe('+2348012345678');
  });

  it('State 2 (Workshop Floor Staff): getShopBundle filters to active workshop order clients only and strips all phone numbers on server', async () => {
    mockCallerUid = 'staff-tailor-1';
    const staffBundle = await getShopBundle('shop-1', 'org-1');

    // Only the customer with an order in this shop is returned (VIP Unordered Client is hidden)
    expect(staffBundle.customers).toHaveLength(1);
    expect(staffBundle.customers[0].id).toBe('cust-with-order');
    expect(staffBundle.customers[0].fullName).toBe('Chief Emeka');
    expect(staffBundle.customers[0].measurements).toEqual({ chest: 42, waist: 36 });
    // Phone number is stripped BEFORE reaching the browser or localStorage
    expect(staffBundle.customers[0].whatsappNumber).toBe('');

    // Paginated directory lookup is also blocked for workshop floor staff
    const pageRes = await getCustomersPage({ orgId: 'org-1' });
    expect('customers' in pageRes && pageRes.customers).toEqual([]);
  });

  it('State 3 (Edge-Case / Accountant & Unauthenticated): strips phone numbers and blocks directory pagination', async () => {
    mockCallerUid = 'accountant-1';
    const accBundle = await getShopBundle('shop-1', 'org-1');
    expect(accBundle.customers).toHaveLength(1);
    expect(accBundle.customers[0].whatsappNumber).toBe('');

    mockCallerUid = '';
    const unauthPage = await getCustomersPage({ orgId: 'org-1' });
    expect('customers' in unauthPage && unauthPage.customers).toEqual([]);
  });
});
