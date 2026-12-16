// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react';
import * as htmlToImage from 'html-to-image';
import { ToastProvider } from '@/contexts/ToastContext';
import OrderReceiptShareSheet from '@/components/orders/OrderReceiptShareSheet';
import { useMobileKeyboardOpen } from '@/hooks/useMobileKeyboardOpen';
import { getReceiptShareCaption } from '@/lib/receipt';
import type { Customer, Order, Shop } from '@/lib/types';

vi.mock('html-to-image', () => ({
  toBlob: vi.fn(),
}));

const richShop = {
  id: 'shop-1',
  name: 'Crown Tailors Lagos',
  slug: 'crown-tailors-lagos',
  ownerUid: 'owner-1',
  orgId: 'org-1',
  isPrimary: true,
  phone: '+2348011112222',
  address: '14 Allen Avenue, Ikeja',
  currency: 'NGN',
  createdAt: '2026-01-01T00:00:00Z',
} as unknown as Shop;

const richCustomer: Customer = {
  id: 'cust-1',
  shopId: 'shop-1',
  fullName: 'Emeka Okafor',
  whatsappNumber: '+2348034445555',
  gender: 'male',
  measurements: { Chest: 42 },
  createdAt: '2026-01-01T00:00:00Z',
};

const richOrder: Order = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  shopId: 'shop-1',
  customerId: 'cust-1',
  customerName: 'Emeka Okafor',
  orderDetails: 'Senator Suit',
  styleName: 'Senator Suit',
  status: 'Documented',
  priority: 'normal',
  totalBill: 65000,
  depositPaid: 30000,
  dueDate: '2026-12-28',
  statusHistory: [],
  createdAt: '2026-12-16T10:00:00Z',
  updatedAt: '2026-12-16T10:00:00Z',
};

function KeyboardHarness() {
  const keyboardOpen = useMobileKeyboardOpen();
  return (
    <div>
      <input aria-label="Chest measurement" type="text" />
      <input aria-label="Urgent order toggle" type="checkbox" />
      <div data-testid="dock" data-hidden={keyboardOpen ? 'true' : 'false'}>
        Create Order
      </div>
    </div>
  );
}

describe('OrderReceiptShareSheet & useMobileKeyboardOpen', () => {
  const originalCanShare = navigator.canShare;
  const originalShare = navigator.share;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(navigator, 'canShare', { value: originalCanShare, configurable: true });
    Object.defineProperty(navigator, 'share', { value: originalShare, configurable: true });
    vi.useRealTimers();
  });

  it('Rich state: renders reusable ReceiptCard, Share Receipt, Share Tracking Link, and shares 420px PNG with tracking caption', async () => {
    const fakeBlob = new Blob(['png-bytes'], { type: 'image/png' });
    vi.mocked(htmlToImage.toBlob).mockResolvedValue(fakeBlob);

    const mockShare = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', { value: mockShare, configurable: true });

    const onViewOrderDetails = vi.fn();
    const trackingUrl = 'https://www.mystitchbooks.com/track/550E8400';

    render(
      <ToastProvider>
        <OrderReceiptShareSheet
          isOpen={true}
          onClose={vi.fn()}
          order={richOrder}
          customer={richCustomer}
          shop={richShop}
          description="Senator Suit for Emeka Okafor has been saved and sent to production."
          trackingUrl={trackingUrl}
          onViewOrderDetails={onViewOrderDetails}
        />
      </ToastProvider>
    );

    expect(screen.getByText('Order Created Successfully')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Share Receipt/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Share Tracking Link/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Share Receipt/i }));

    await waitFor(() => {
      expect(mockShare).toHaveBeenCalledTimes(1);
    });

    const sharePayload = mockShare.mock.calls[0][0];
    expect(sharePayload.files).toHaveLength(1);
    expect(sharePayload.text).toBe(`You can track your order from here: ${trackingUrl}`);
    expect(htmlToImage.toBlob).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      expect.objectContaining({ width: 420 })
    );

    fireEvent.click(screen.getByRole('button', { name: /View Order Details/i }));
    expect(onViewOrderDetails).toHaveBeenCalledTimes(1);
  });

  it('Sparse state: omits Share Tracking Link when customer has no WhatsApp number and handles minimal shop', () => {
    const sparseCustomer: Customer = {
      id: 'cust-2',
      shopId: 'shop-1',
      fullName: 'Tunde',
      whatsappNumber: '',
      gender: 'male',
      measurements: {},
      createdAt: '2026-01-01T00:00:00Z',
    };

    render(
      <ToastProvider>
        <OrderReceiptShareSheet
          isOpen={true}
          onClose={vi.fn()}
          order={{ ...richOrder, depositPaid: 0, dueDate: undefined }}
          customer={sparseCustomer}
          shop={null}
        />
      </ToastProvider>
    );

    expect(screen.getByRole('button', { name: /Share Receipt/i })).toBeTruthy();
    expect(screen.queryByText(/Share Tracking Link/i)).toBeNull();
  });

  it('Edge-case state: disables Share Tracking Link when savedOffline is true and falls back to plain receipt caption', () => {
    expect(getReceiptShareCaption(null)).toBe('Here is your order receipt.');

    render(
      <ToastProvider>
        <OrderReceiptShareSheet
          isOpen={true}
          onClose={vi.fn()}
          order={richOrder}
          customer={richCustomer}
          shop={richShop}
          savedOffline={true}
        />
      </ToastProvider>
    );

    expect(screen.getByText('Order Saved on This Device')).toBeTruthy();
    const offlineBtn = screen.getByRole('button', { name: /Share Tracking Link After Sync/i });
    expect((offlineBtn as HTMLButtonElement).disabled).toBe(true);
  });

  it('useMobileKeyboardOpen hides bottom CTA when text input is focused on mobile and restores it on blur', () => {
    vi.useFakeTimers();
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });

    render(<KeyboardHarness />);

    const dock = screen.getByTestId('dock');
    expect(dock.getAttribute('data-hidden')).toBe('false');

    // Focusing a checkbox must NOT hide the CTA
    const checkbox = screen.getByLabelText('Urgent order toggle');
    fireEvent.focusIn(checkbox);
    expect(dock.getAttribute('data-hidden')).toBe('false');

    // Focusing a text input hides the CTA
    const textInput = screen.getByLabelText('Chest measurement');
    fireEvent.focusIn(textInput);
    expect(dock.getAttribute('data-hidden')).toBe('true');

    // Blurring restores the CTA after debounce
    fireEvent.focusOut(textInput);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(dock.getAttribute('data-hidden')).toBe('false');
  });
});
