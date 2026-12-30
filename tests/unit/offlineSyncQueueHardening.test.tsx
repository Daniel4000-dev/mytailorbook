// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/react';
import {
  clearOfflineOutbox,
  enqueueOfflineMutation,
  getPendingMutations,
  isOfflineOrNetworkError,
  replaceOfflineCustomerIdInOutbox,
  replayOfflineQueue,
  withNetworkTimeout,
} from '@/lib/offline/outbox';

const mockShowToast = vi.fn();
const mockRefreshShop = vi.fn();
const mockAddCustomerAction = vi.fn();
const mockAddOrderAction = vi.fn();
const mockGetPendingPhotos = vi.fn().mockResolvedValue([]);
const mockRemovePendingPhoto = vi.fn().mockResolvedValue(undefined);
const mockStorageUpload = vi.fn().mockResolvedValue({ error: null });

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    refreshShop: mockRefreshShop,
    activeBranchId: 'shop-1',
    currentShop: { id: 'shop-1', orgId: 'org-1' },
  }),
}));

vi.mock('@/app/actions', () => ({
  updateOrderStatusAction: vi.fn().mockResolvedValue({}),
  updateOrderAction: vi.fn().mockResolvedValue({}),
  addOrderAction: (...args: unknown[]) => mockAddOrderAction(...args),
  addOrderBatchAction: vi.fn().mockResolvedValue({}),
  addCustomerAction: (...args: unknown[]) => mockAddCustomerAction(...args),
  updateCustomerMeasurementsAction: vi.fn().mockResolvedValue({}),
  updateCustomerProfileAction: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/app/actions/order_payments', () => ({
  addPayment: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/app/actions/expenses', () => ({
  addExpense: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/lib/streakClient', () => ({
  logStreakAction: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/offline/mediaStore', () => ({
  getPendingPhotos: (...args: unknown[]) => mockGetPendingPhotos(...args),
  removePendingPhoto: (...args: unknown[]) => mockRemovePendingPhoto(...args),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    storage: {
      from: () => ({
        upload: (...args: unknown[]) => mockStorageUpload(...args),
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://cdn.example.com/${path}` } }),
      }),
    },
  }),
}));

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span data-testid={`sym-${name}`} />,
}));

import OfflineSyncManager from '@/components/pwa/OfflineSyncManager/OfflineSyncManager';

describe('Offline Sync Queue Hardening', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearOfflineOutbox();
    mockGetPendingPhotos.mockResolvedValue([]);
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });

  afterEach(() => {
    cleanup();
    clearOfflineOutbox();
  });

  it('recognizes OfflineTimeout as a network/offline error for automatic queueing', async () => {
    expect(isOfflineOrNetworkError(new Error('OfflineTimeout'))).toBe(true);
    expect(isOfflineOrNetworkError(new Error('Offline'))).toBe(true);
    expect(isOfflineOrNetworkError(new Error('Failed to fetch'))).toBe(true);
    expect(isOfflineOrNetworkError(new Error('Validation failed: invalid phone'))).toBe(false);

    // Stalled "Lie-Fi" request rejects with OfflineTimeout cleanly
    const stalled = new Promise<string>(() => {});
    await expect(withNetworkTimeout(stalled, 20)).rejects.toThrow('OfflineTimeout');
  });

  it('Rich State: rewrites offline_cust_* ID to real UUID across queued ADD_ORDER and ADD_ORDER_BATCH during replay', async () => {
    const tempCustId = 'offline_cust_1735000000000';
    const realCustId = '11111111-2222-4333-8444-555555555555';

    enqueueOfflineMutation('ADD_CUSTOMER', {
      offlineCustomerId: tempCustId,
      customer: { fullName: 'Tunde Ade', whatsappNumber: '+2348012345678' },
      orgId: 'org-1',
      shopId: 'shop-1',
    });
    enqueueOfflineMutation('ADD_ORDER', {
      shopId: 'shop-1',
      order: { id: 'ord-1', customerId: tempCustId, styleName: 'Senator' },
    });
    enqueueOfflineMutation('ADD_ORDER_BATCH', {
      shopId: 'shop-1',
      garments: [{ id: 'ord-2', customerId: tempCustId, styleName: 'Agbada' }],
    });

    const seenOrderCustomerIds: string[] = [];
    const res = await replayOfflineQueue(async (mutation) => {
      if (mutation.type === 'ADD_CUSTOMER') {
        replaceOfflineCustomerIdInOutbox(tempCustId, realCustId);
        return { success: true };
      }
      if (mutation.type === 'ADD_ORDER') {
        const order = (mutation.payload as { order: { customerId: string } }).order;
        seenOrderCustomerIds.push(order.customerId);
        return { success: true };
      }
      if (mutation.type === 'ADD_ORDER_BATCH') {
        const garments = (mutation.payload as { garments: Array<{ customerId: string }> }).garments;
        seenOrderCustomerIds.push(garments[0].customerId);
        return { success: true };
      }
      return { success: true };
    });

    expect(res).toEqual({ syncedCount: 3, failedCount: 0 });
    expect(seenOrderCustomerIds).toEqual([realCustId, realCustId]);
    expect(getPendingMutations()).toHaveLength(0);
  });

  it('Sparse State: drains pending IndexedDB offline photos even when JSON outbox is empty', async () => {
    mockGetPendingPhotos.mockResolvedValue([
      {
        id: 'photo-1',
        folder: 'shop-1',
        fileName: 'fabric.jpg',
        blob: new Blob(['img'], { type: 'image/jpeg' }),
        entityId: 'ord-real-1',
        field: 'fabricImageUrl',
      },
    ]);

    render(<OfflineSyncManager />);

    await waitFor(() => {
      expect(mockStorageUpload).toHaveBeenCalledTimes(1);
      expect(mockRemovePendingPhoto).toHaveBeenCalledWith('photo-1');
    });
  });

  it('Edge-Case State: OfflineSyncManager replays ADD_CUSTOMER -> ADD_ORDER end-to-end on mount', async () => {
    const tempCustId = 'offline_cust_999';
    const realCustId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    mockAddCustomerAction.mockResolvedValue({ newCustomer: { id: realCustId }, customers: [] });
    mockAddOrderAction.mockResolvedValue({ id: 'ord-uuid-1' });

    enqueueOfflineMutation('ADD_CUSTOMER', {
      offlineCustomerId: tempCustId,
      customer: { fullName: 'Ngozi Obi', whatsappNumber: '+2348099999999' },
      orgId: 'org-1',
      shopId: 'shop-1',
    });
    enqueueOfflineMutation('ADD_ORDER', {
      shopId: 'shop-1',
      order: { id: 'ord-uuid-1', customerId: tempCustId, styleName: 'Kaftan' },
    });

    render(<OfflineSyncManager />);

    await waitFor(() => {
      expect(mockAddOrderAction).toHaveBeenCalledWith(
        'shop-1',
        expect.objectContaining({ customerId: realCustId })
      );
    });
    expect(getPendingMutations()).toHaveLength(0);
  });

  it('drains LOG_STREAK_ACTION cleanly even when XP is disabled (returns null) and discards permanently throwing non-network mutations after 5 retries', async () => {
    const { logStreakAction } = await import('@/lib/streakClient');
    vi.mocked(logStreakAction).mockResolvedValueOnce(null as unknown as never);

    enqueueOfflineMutation('LOG_STREAK_ACTION', { action: 'created_order', xpAmount: 20 });
    render(<OfflineSyncManager />);

    await waitFor(() => {
      expect(getPendingMutations()).toHaveLength(0);
    });

    // Non-network thrown error self-heals after 5 retries instead of jamming forever
    enqueueOfflineMutation('UPDATE_ORDER', { orderId: 'bad-id', updates: {} });
    for (let i = 0; i < 5; i++) {
      await replayOfflineQueue(async () => {
        throw new Error('Unexpected server schema mismatch');
      });
    }
    expect(getPendingMutations()).toHaveLength(0);
  });
});

