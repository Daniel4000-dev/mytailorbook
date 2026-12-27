import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { ToastProvider } from '@/contexts/ToastContext';
import ReceiptCard from '@/app/receipt/[orderId]/_components/ReceiptCard';
import FabricDetailSheet from '@/app/(app)/fabrics/_components/FabricDetailSheet';
import WhatsAppOptionsSheet from '@/app/(app)/production/[orderId]/_components/WhatsAppOptionsSheet';
import { getWorkshopCrestDataUrl } from '@/lib/receipt';
import {
  clearOfflineOutbox,
  enqueueOfflineMutation,
  getPendingCount,
  isOfflineOrNetworkError,
  isOrderPendingOffline,
  replayOfflineQueue,
} from '@/lib/offline/outbox';
import type { Order, Customer, Shop } from '@/lib/types';

const mockUpdateOrderStatus = vi.fn();
const mockUpdateOrder = vi.fn();
const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'tailor-1', name: 'Master Cutter', role: 'Owner', shopId: 'shop-1', orgId: 'org-1' },
    loading: false,
  }),
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    customers: [],
    currentShop: {
      id: 'shop-1',
      name: 'Crown Tailors',
      currency: 'NGN',
      ownerUid: 'tailor-1',
      orgId: 'org-1',
      isPrimary: true,
      subscriptionStatus: 'active',
      createdAt: '2026-01-01T00:00:00Z',
    },
    staffMembers: [],
    updateOrder: mockUpdateOrder,
    updateOrderStatus: mockUpdateOrderStatus,
  }),
}));

describe('Production Hotfix: Duplicate Orders, Tracking Links, Offline Notice & Stage Progress', () => {
  beforeEach(() => {
    clearOfflineOutbox();
    mockUpdateOrderStatus.mockReset();
    mockUpdateOrder.mockReset();
    mockPush.mockReset();
  });

  afterEach(() => {
    cleanup();
    clearOfflineOutbox();
  });

  describe('Offline Outbox Idempotency & Legacy Stale-ID Recovery', () => {
    it('detects pre-generated UUID orders pending in ADD_ORDER_BATCH and UPDATE_ORDER_STATUS outbox', () => {
      const realUuid = '550e8400-e29b-41d4-a716-446655440000';
      expect(isOrderPendingOffline(realUuid)).toBe(false);

      enqueueOfflineMutation('ADD_ORDER_BATCH', {
        shopId: 'shop-1',
        garments: [{ id: realUuid, customerName: 'Chief Adebayo' }],
      });
      expect(isOrderPendingOffline(realUuid)).toBe(true);
      expect(isOrderPendingOffline('11111111-1111-4111-8111-111111111111')).toBe(false);

      // Legacy offline_ord_ IDs are always flagged as pending/unsynced
      expect(isOrderPendingOffline('offline_ord_1733362212345_0')).toBe(true);
    });

    it('distinguishes genuine network errors from server/Postgres validation errors', () => {
      expect(isOfflineOrNetworkError(new Error('Offline'))).toBe(true);
      expect(isOfflineOrNetworkError(new Error('TypeError: Failed to fetch'))).toBe(true);
      expect(isOfflineOrNetworkError(new Error('fetch failed'))).toBe(true);
      expect(isOfflineOrNetworkError(new Error('invalid input syntax for type uuid'))).toBe(false);
      expect(isOfflineOrNetworkError(new Error('Free plan limit reached'))).toBe(false);
    });

    it('discards stale legacy offline_ord_ and 22P02 mutations during replay so queue never stalls', async () => {
      enqueueOfflineMutation('UPDATE_ORDER_STATUS', {
        orderId: 'offline_ord_1733362212345_0',
        newStatus: 'Cutting',
      });
      expect(getPendingCount()).toBe(1);

      const res = await replayOfflineQueue(async () => ({
        success: false,
        error: 'STALE_OFFLINE_ID',
      }));

      expect(res.failedCount).toBe(1);
      expect(getPendingCount()).toBe(0);
    });
  });

  describe('ReceiptCard Tracking Reference & Mount Verification (Rich, Sparse, Edge-Case)', () => {
    const richShop: Shop = {
      id: 'shop-1',
      slug: 'crown-tailors',
      name: 'Crown Tailors',
      currency: 'NGN',
      ownerUid: 'owner-1',
      orgId: 'org-1',
      isPrimary: true,
      portfolioTemplate: 'editorial',
      portfolioAccent: 'sand',
      defaultTrackingLinkEnabled: true,
      subscriptionStatus: 'active',
      createdAt: '2026-01-01T00:00:00Z',
    };

    const richCustomer: Customer = {
      id: 'cust-1',
      shopId: 'shop-1',
      fullName: 'Chief Adeleke Babatunde',
      whatsappNumber: '+2348031234567',
      gender: 'male',
      createdAt: '2026-01-01T00:00:00Z',
    };

    const richOrder: Order = {
      id: '550e8400-e29b-41d4-a716-446655449999',
      shopId: 'shop-1',
      customerId: 'cust-1',
      customerName: 'Chief Adeleke Babatunde',
      styleName: 'Senator Suit',
      orderDetails: 'Senator Suit for Chief Adeleke Babatunde',
      status: 'Documented',
      priority: 'normal',
      totalBill: 85000,
      depositPaid: 50000,
      statusHistory: [],
      createdAt: '2026-11-24T12:00:00Z',
      updatedAt: '2026-11-24T12:00:00Z',
    };

    it('renders the leading 8-char UUID prefix (resolvable by /track/) on Rich data', () => {
      render(
        <ReceiptCard
          order={richOrder}
          customer={richCustomer}
          shop={richShop}
          balanceOwed={35000}
          clientStageLabel="Confirmed"
        />
      );

      // Leading 8 hex chars of 550e8400-... (NOT trailing 55449999)
      expect(screen.getByText('#550E8400')).toBeTruthy();
      expect(screen.getByText('MTB-550E8400')).toBeTruthy();
      expect(screen.queryByText(/55449999/i)).toBeNull();
      // Receipt card no longer displays live tracking URL, Official bespoke order copy, or Verified badge
      expect(screen.queryByText(/Live tracking:/i)).toBeNull();
      expect(screen.queryByText(/Official bespoke order/i)).toBeNull();
      expect(screen.queryByText(/Verified Bespoke Receipt/i)).toBeNull();
      // Single-garment order details should not contain "(1 of 1)"
      expect(screen.queryByText(/1 of 1/i)).toBeNull();
    });

    it('mounts safely with Sparse data (null customer and null shop)', () => {
      const sparseOrder: Order = {
        ...richOrder,
        id: 'abcdef12-0000-4000-8000-000000000001',
        depositPaid: 0,
        styleName: undefined,
      };
      render(
        <ReceiptCard
          order={sparseOrder}
          customer={null}
          shop={null}
          balanceOwed={85000}
          clientStageLabel="Confirmed"
        />
      );

      expect(screen.getByText('#ABCDEF12')).toBeTruthy();
      expect(screen.queryByText(/\/track\//i)).toBeNull();
    });

    it('mounts safely with Edge-Case / short non-UUID order ID', () => {
      const edgeOrder: Order = {
        ...richOrder,
        id: 'short1',
        totalBill: 0,
        depositPaid: 0,
      };
      render(
        <ReceiptCard
          order={edgeOrder}
          customer={null}
          shop={null}
          balanceOwed={0}
          clientStageLabel="Delivered"
        />
      );

      expect(screen.getByText('MTB-SHORT1')).toBeTruthy();
      expect(screen.queryByText(/\/track\//i)).toBeNull();
    });
  });

  describe('FabricDetailSheet Stage Progress Updates (Online, Offline Local-Only, Error Rollback)', () => {
    const baseOrder: Order = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      shopId: 'shop-1',
      customerId: 'cust-1',
      customerName: 'Amaka Obi',
      styleName: 'Corset Gown',
      orderDetails: 'Corset Gown for Amaka Obi',
      status: 'Documented',
      priority: 'rush',
      materialSuppliedBy: 'customer',
      totalBill: 120000,
      depositPaid: 60000,
      images: [{ url: 'https://example.com/fabric.jpg', stage: 'Documented', uploadedAt: '2026-11-24T10:00:00Z' }],
      statusHistory: [],
      createdAt: '2026-11-24T10:00:00Z',
      updatedAt: '2026-11-24T10:00:00Z',
    };

    it('shows success toast on online stage progression (Rich data)', async () => {
      mockUpdateOrderStatus.mockResolvedValueOnce({ queuedOffline: false });

      render(
        <ToastProvider>
          <FabricDetailSheet order={baseOrder} isOpen={true} onClose={vi.fn()} />
        </ToastProvider>
      );

      const moveBtn = screen.getByRole('button', { name: /Start Cutting Cloth/i });
      fireEvent.click(moveBtn);

      await waitFor(() => {
        expect(mockUpdateOrderStatus).toHaveBeenCalledWith(
          baseOrder.id,
          'Cutting',
          'tailor-1',
          'Master Cutter'
        );
      });

      expect(await screen.findByText(/Moved to Cutting \(On the Shears\)!/i)).toBeTruthy();
    });

    it('shows explicit local-only offline notice when stage update is queued offline (Sparse data)', async () => {
      mockUpdateOrderStatus.mockResolvedValueOnce({ queuedOffline: true });
      const sparseOrder: Order = {
        ...baseOrder,
        images: [],
        styleName: undefined,
        priority: 'normal',
      };

      render(
        <ToastProvider>
          <FabricDetailSheet order={sparseOrder} isOpen={true} onClose={vi.fn()} />
        </ToastProvider>
      );

      const moveBtn = screen.getByRole('button', { name: /Start Cutting Cloth/i });
      fireEvent.click(moveBtn);

      expect(
        await screen.findByText(/Saved on this device only \(offline\)/i)
      ).toBeTruthy();
    });

    it('shows error toast when online stage update fails instead of falsely confirming success (Edge-Case)', async () => {
      mockUpdateOrderStatus.mockRejectedValueOnce(
        new Error('This order is still syncing to the server.')
      );
      const edgeOrder: Order = {
        ...baseOrder,
        id: 'offline_ord_legacy_123',
        customerName: '',
      };

      render(
        <ToastProvider>
          <FabricDetailSheet order={edgeOrder} isOpen={true} onClose={vi.fn()} />
        </ToastProvider>
      );

      const moveBtn = screen.getByRole('button', { name: /Start Cutting Cloth/i });
      fireEvent.click(moveBtn);

      expect(
        await screen.findByText(/This order is still syncing to the server\./i)
      ).toBeTruthy();
      expect(screen.queryByText(/Moved to Cutting \(On the Shears\)!/i)).toBeNull();
    });
  });

  describe('Brand-Colored Receipt Crest & WhatsAppOptionsSheet Digital Receipt Share', () => {
    it('uses MyStitchBook Adire Indigo brand colors instead of OPay emerald green in the workshop crest', () => {
      const crest = decodeURIComponent(getWorkshopCrestDataUrl('Crown Tailors'));
      expect(crest).toContain('#4338CA');
      expect(crest).toContain('#312E81');
      expect(crest).not.toContain('#064E3B');
      expect(crest).not.toContain('#00B875');
    });

    it('renders Send Receipt Image alongside Send Progress Report and shares PNG + caption on Rich data', async () => {
      const onClose = vi.fn();
      const mockShare = vi.fn().mockResolvedValue(undefined);
      const originalCanShare = navigator.canShare;
      const originalShare = navigator.share;
      Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
      Object.defineProperty(navigator, 'share', { value: mockShare, configurable: true });

      const htmlToImage = await import('html-to-image');
      const toBlobSpy = vi
        .spyOn(htmlToImage, 'toBlob')
        .mockResolvedValue(new Blob(['fake-png'], { type: 'image/png' }));

      const sampleOrder: Order = {
        id: '550e8400-e29b-41d4-a716-446655440000',
        shopId: 'shop-1',
        customerId: 'cust-1',
        customerName: 'Chief Adeleke Babatunde',
        styleName: 'Senator Suit',
        orderDetails: 'Senator Suit for Chief Adeleke Babatunde',
        status: 'Ready',
        priority: 'normal',
        totalBill: 85000,
        depositPaid: 50000,
        statusHistory: [],
        createdAt: '2026-11-24T12:00:00Z',
        updatedAt: '2026-11-24T12:00:00Z',
      };

      render(
        <ToastProvider>
          <WhatsAppOptionsSheet
            isOpen={true}
            onClose={onClose}
            customerName="Chief Adeleke Babatunde"
            whatsappNumber="+2348031234567"
            progressMessage="Your Senator Suit is currently in Cutting."
            orderStatus="Ready"
            garmentName="Senator Suit"
            shopName="Crown Tailors"
            orderRef="550E"
            order={sampleOrder}
          />
        </ToastProvider>
      );

      expect(screen.getByText('Share Tracking Link')).toBeTruthy();
      expect(screen.getByText('Share Receipt')).toBeTruthy();
      expect(screen.getByText(/Shares the official receipt image with the order tracking link/i)).toBeTruthy();
      expect(screen.getByText('Request Client Event Photos')).toBeTruthy();

      const receiptBtn = screen.getByRole('button', { name: /Share Receipt/i });
      fireEvent.click(receiptBtn);

      await waitFor(() => {
        expect(mockShare).toHaveBeenCalledTimes(1);
      });

      const shareArg = mockShare.mock.calls[0][0];
      expect(shareArg.files).toHaveLength(1);
      expect(shareArg.text).toMatch(/^You can track your order from here: https?:\/\/.+\/track\/.+/);
      expect(onClose).toHaveBeenCalledTimes(1);

      toBlobSpy.mockRestore();
      Object.defineProperty(navigator, 'canShare', { value: originalCanShare, configurable: true });
      Object.defineProperty(navigator, 'share', { value: originalShare, configurable: true });
    });

    it('mounts safely on Sparse data (no order prop hides receipt image button)', () => {
      render(
        <ToastProvider>
          <WhatsAppOptionsSheet
            isOpen={true}
            onClose={vi.fn()}
            customerName="Amaka"
            whatsappNumber="+2348099999999"
            progressMessage="Order confirmed."
          />
        </ToastProvider>
      );

      expect(screen.getByText('Share Tracking Link')).toBeTruthy();
      expect(screen.queryByText('Share Receipt')).toBeNull();
    });

    it('mounts safely on Edge-Case data (empty customer name, minimal order)', () => {
      const edgeOrder: Order = {
        id: 'short1',
        shopId: 'shop-1',
        customerId: 'cust-1',
        customerName: '',
        orderDetails: '',
        status: 'Documented',
        priority: 'normal',
        totalBill: 0,
        depositPaid: 0,
        statusHistory: [],
        createdAt: '2026-11-24T12:00:00Z',
        updatedAt: '2026-11-24T12:00:00Z',
      };

      render(
        <ToastProvider>
          <WhatsAppOptionsSheet
            isOpen={true}
            onClose={vi.fn()}
            customerName=""
            whatsappNumber="+2348099999999"
            progressMessage=""
            order={edgeOrder}
          />
        </ToastProvider>
      );

      expect(screen.getByText('Message Client')).toBeTruthy();
      expect(screen.getByText('Share Receipt')).toBeTruthy();
    });
  });
});

