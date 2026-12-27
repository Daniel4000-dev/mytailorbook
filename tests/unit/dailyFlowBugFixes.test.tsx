// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { ToastProvider } from '@/contexts/ToastContext';

const mockAddPayment = vi.fn();
const mockDeletePaymentAction = vi.fn();
const mockGetOrderPayments = vi.fn();
const mockUpdateCustomerWallet = vi.fn();
const mockToggleOrderReminderMuteAction = vi.fn();

vi.mock('@/app/actions/order_payments', () => ({
  addPayment: (...args: unknown[]) => mockAddPayment(...args),
  deletePaymentAction: (...args: unknown[]) => mockDeletePaymentAction(...args),
  getOrderPayments: (...args: unknown[]) => mockGetOrderPayments(...args),
}));

vi.mock('@/app/actions/customers', () => ({
  updateCustomerWallet: (...args: unknown[]) => mockUpdateCustomerWallet(...args),
}));

vi.mock('@/app/actions', () => ({
  toggleOrderReminderMuteAction: (...args: unknown[]) => mockToggleOrderReminderMuteAction(...args),
}));

import HandoverPaymentSheet from '@/app/(app)/production/[orderId]/_components/HandoverPaymentSheet';
import OrderPayments from '@/app/(app)/production/[orderId]/_components/OrderPayments';
import type { Order, Customer } from '@/lib/types';

const BASE_ORDER: Order = {
  id: 'ord-daily-1',
  shopId: 'shop-branch-b',
  customerId: 'cust-daily-1',
  customerName: 'Chinedu Okafor',
  styleName: 'Senator',
  orderDetails: 'Navy Blue Senator',
  status: 'Ready',
  priority: 'normal',
  totalBill: 80000,
  depositPaid: 30000,
  statusHistory: [],
  createdAt: '2026-06-01T10:00:00.000Z',
  updatedAt: '2026-06-02T10:00:00.000Z',
};

const BASE_CUSTOMER: Customer = {
  id: 'cust-daily-1',
  shopId: 'shop-branch-b',
  fullName: 'Chinedu Okafor',
  whatsappNumber: '+2348012345678',
  gender: 'male',
  createdAt: '2026-06-01T10:00:00.000Z',
};

describe('Daily Bespoke Flow Bug Fixes: HandoverPaymentSheet & OrderPayments', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOrderPayments.mockResolvedValue({ data: [] });
    mockUpdateCustomerWallet.mockResolvedValue({ success: true });
  });

  afterEach(() => {
    cleanup();
  });

  it('State 1 (Rich Data / HandoverPaymentSheet): syncs amount when balanceOwed drops and blocks store_credit overdraw', async () => {
    const onRecord = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <HandoverPaymentSheet
        isOpen={false}
        onClose={vi.fn()}
        order={BASE_ORDER}
        customer={BASE_CUSTOMER}
        balanceOwed={50000}
        currency="NGN"
        walletBalance={10000}
        onRecordPaymentAndDeliver={onRecord}
        onDeliverWithBalanceDue={vi.fn().mockResolvedValue(undefined)}
      />
    );

    // Partial payment drops balance from 50,000 to 30,000 before sheet opens
    rerender(
      <HandoverPaymentSheet
        isOpen={true}
        onClose={vi.fn()}
        order={{ ...BASE_ORDER, depositPaid: 50000 }}
        customer={BASE_CUSTOMER}
        balanceOwed={30000}
        currency="NGN"
        walletBalance={10000}
        onRecordPaymentAndDeliver={onRecord}
        onDeliverWithBalanceDue={vi.fn().mockResolvedValue(undefined)}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Record ₦30,000 & Deliver/i })).toBeDefined();
    });

    // Selecting store_credit when requested 30,000 > walletBalance 10,000 blocks submit
    const methodSelect = screen.getByLabelText(/Payment Method/i);
    fireEvent.change(methodSelect, { target: { value: 'store_credit' } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeDefined();
      expect(screen.getByText(/exceeds available wallet balance/i)).toBeDefined();
      const submitBtn = screen.getByRole('button', { name: /Record ₦30,000 & Deliver/i }) as HTMLButtonElement;
      expect(submitBtn.disabled).toBe(true);
    });
  });

  it('State 2 (Sparse / Legacy OrderPayments): preserves prior deposit when payments table starts empty and refreshes on initialAmountPaid change', async () => {
    const onPaymentAdded = vi.fn();
    mockGetOrderPayments.mockResolvedValue({ data: [] });
    mockAddPayment.mockResolvedValue({
      data: {
        id: 'pay-new-1',
        order_id: 'ord-daily-1',
        amount: 10000,
        method: 'transfer',
        date: '2026-06-03T10:00:00.000Z',
      },
      updatedDepositPaid: 30000,
    });

    const { rerender } = render(
      <ToastProvider>
        <OrderPayments
          orderId="ord-daily-1"
          customerId="cust-daily-1"
          walletBalance={0}
          totalBill={80000}
          initialAmountPaid={20000}
          currency="NGN"
          defaultOpen={true}
          onPaymentAdded={onPaymentAdded}
        />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(mockGetOrderPayments).toHaveBeenCalledTimes(1);
    });

    const amountInput = screen.getByLabelText(/Amount/i) as HTMLInputElement;
    // Verify 1-tap Full Balance shortcut populates remaining balance (₦60,000)
    fireEvent.click(screen.getByRole('button', { name: /Full Balance \(₦60,000\)/i }));
    expect(amountInput.value).toBe('60,000');

    fireEvent.change(amountInput, { target: { value: '10000' } });
    fireEvent.click(screen.getByRole('button', { name: /Log Payment/i }));

    await waitFor(() => {
      // Must report 30,000 (20,000 prior deposit + 10,000 new), never wiping out to 10,000
      expect(onPaymentAdded).toHaveBeenCalledWith(30000);
    });

    // When HandoverPaymentSheet records another payment and updates initialAmountPaid, ledger refreshes
    rerender(
      <ToastProvider>
        <OrderPayments
          orderId="ord-daily-1"
          customerId="cust-daily-1"
          walletBalance={0}
          totalBill={80000}
          initialAmountPaid={80000}
          currency="NGN"
          defaultOpen={true}
          onPaymentAdded={onPaymentAdded}
        />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(mockGetOrderPayments).toHaveBeenCalledTimes(2);
    });
  });

  it('State 3 (Edge-Case / Zero Balance Handover): handles zero balance cleanly without negative inputs', async () => {
    render(
      <HandoverPaymentSheet
        isOpen={true}
        onClose={vi.fn()}
        order={{ ...BASE_ORDER, depositPaid: 80000 }}
        customer={null}
        balanceOwed={0}
        currency="NGN"
        walletBalance={0}
        onRecordPaymentAndDeliver={vi.fn().mockResolvedValue(undefined)}
        onDeliverWithBalanceDue={vi.fn().mockResolvedValue(undefined)}
      />
    );

    const submitBtn = screen.getByRole('button', { name: /Record ₦0 & Deliver/i }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
  });

  it('Void Mistyped Payment: requires 2-step confirmation, voids payment, refunds store credit wallet, and updates balance', async () => {
    const onPaymentAdded = vi.fn();
    mockGetOrderPayments.mockResolvedValue({
      data: [
        {
          id: '11111111-1111-1111-1111-111111111111',
          order_id: 'ord-daily-1',
          amount: 15000,
          method: 'store_credit',
          reference_note: 'Mistyped amount',
          date: '2026-06-03T10:00:00.000Z',
        },
      ],
    });
    mockDeletePaymentAction.mockResolvedValue({
      success: true,
      updatedDepositPaid: 15000,
      refundedMethod: 'store_credit',
      refundedAmount: 15000,
    });

    render(
      <ToastProvider>
        <OrderPayments
          orderId="ord-daily-1"
          customerId="cust-daily-1"
          walletBalance={5000}
          totalBill={80000}
          initialAmountPaid={30000}
          currency="NGN"
          defaultOpen={true}
          onPaymentAdded={onPaymentAdded}
        />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Mistyped amount/i)).toBeDefined();
    });

    // Step 1: tap Void -> reveals inline Confirm & Cancel (does not delete yet)
    fireEvent.click(screen.getByRole('button', { name: /Void ₦15,000 payment/i }));
    expect(mockDeletePaymentAction).not.toHaveBeenCalled();

    // Step 2: tap Confirm -> voids payment, refunds store credit, and updates order total
    fireEvent.click(screen.getByRole('button', { name: /^Confirm$/i }));

    await waitFor(() => {
      expect(mockDeletePaymentAction).toHaveBeenCalledWith('11111111-1111-1111-1111-111111111111');
      expect(mockUpdateCustomerWallet).toHaveBeenCalledWith('cust-daily-1', 15000);
      expect(onPaymentAdded).toHaveBeenCalledWith(15000);
    });
  });
});

