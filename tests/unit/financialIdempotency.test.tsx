import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { ToastProvider } from '@/contexts/ToastContext';
import OrderExpenses from '@/app/(app)/production/[orderId]/_components/OrderExpenses';
import OrderPayments from '@/app/(app)/production/[orderId]/_components/OrderPayments';

const mockAddExpense = vi.fn();
const mockGetOrderExpenses = vi.fn();
const mockAddPayment = vi.fn();
const mockGetOrderPayments = vi.fn();
const mockEnqueueOfflineMutation = vi.fn();

vi.mock('server-only', () => ({}));

vi.mock('@/app/actions/expenses', () => ({
  addExpense: (...args: any[]) => mockAddExpense(...args),
  getOrderExpenses: (...args: any[]) => mockGetOrderExpenses(...args),
}));

vi.mock('@/app/actions/order_payments', () => ({
  addPayment: (...args: any[]) => mockAddPayment(...args),
  getOrderPayments: (...args: any[]) => mockGetOrderPayments(...args),
}));

vi.mock('@/app/actions/customers', () => ({
  updateCustomerWallet: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/app/actions', () => ({
  toggleOrderReminderMuteAction: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/offline/outbox', () => ({
  enqueueOfflineMutation: (...args: any[]) => mockEnqueueOfflineMutation(...args),
}));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe('Financial Idempotency Component Mount Suite (Rich, Sparse, Edge-Case)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOrderExpenses.mockResolvedValue([]);
    mockGetOrderPayments.mockResolvedValue({ data: [] });
  });

  afterEach(() => {
    cleanup();
  });

  it('Rich state: OrderExpenses passes deterministic client UUID and blocks rapid double-tap duplicates', async () => {
    let resolveExpense!: (val: any) => void;
    mockAddExpense.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveExpense = resolve;
        })
    );

    render(
      <ToastProvider>
        <OrderExpenses orderId="ord-1" shopId="shop-1" totalBill={120000} currency="NGN" />
      </ToastProvider>
    );

    fireEvent.click(screen.getByText(/Cost & Profit Calculator/i));
    await waitFor(() => expect(mockGetOrderExpenses).toHaveBeenCalledWith('ord-1'));

    fireEvent.click(screen.getByRole('button', { name: /Add/i }));
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Guinea Brocade 5 yards/i), {
      target: { value: '3 Yards Aso Oke Lining' },
    });
    const amountInput = screen.getByLabelText(/Amount/i);
    fireEvent.change(amountInput, { target: { value: '15000' } });

    const saveBtn = screen.getByRole('button', { name: /Save/i });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(mockAddExpense).toHaveBeenCalledTimes(1);
    const payload = mockAddExpense.mock.calls[0][0];
    expect(payload.id).toMatch(UUID_RE);
    expect(payload.amount).toBe(15000);
    expect(mockEnqueueOfflineMutation).not.toHaveBeenCalled();

    resolveExpense({
      ...payload,
      createdAt: new Date().toISOString(),
    });

    await waitFor(() => expect(screen.getByText('3 Yards Aso Oke Lining')).toBeTruthy());
  });

  it('Sparse state: OrderPayments passes clientPaymentId UUID and guards against double submission', async () => {
    let resolvePayment!: (val: any) => void;
    mockAddPayment.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePayment = resolve;
        })
    );
    const onPaymentAdded = vi.fn();

    render(
      <ToastProvider>
        <OrderPayments
          orderId="ord-2"
          customerId="cust-2"
          walletBalance={0}
          totalBill={80000}
          initialAmountPaid={0}
          currency="NGN"
          onPaymentAdded={onPaymentAdded}
        />
      </ToastProvider>
    );

    fireEvent.click(screen.getByText(/Payment Ledger/i));
    await waitFor(() => expect(mockGetOrderPayments).toHaveBeenCalledWith('ord-2'));

    const amountInput = screen.getByPlaceholderText(/e\.g\. 10000/i);
    fireEvent.change(amountInput, { target: { value: '40000' } });

    const form = amountInput.closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(mockAddPayment).toHaveBeenCalledTimes(1);
    const [orderIdArg, amountArg, methodArg, _noteArg, clientPaymentId] = mockAddPayment.mock.calls[0];
    expect(orderIdArg).toBe('ord-2');
    expect(amountArg).toBe(40000);
    expect(methodArg).toBe('transfer');
    expect(clientPaymentId).toMatch(UUID_RE);

    resolvePayment({
      data: {
        id: clientPaymentId,
        order_id: 'ord-2',
        amount: 40000,
        method: 'transfer',
        date: new Date().toISOString(),
      },
    });

    await waitFor(() => expect(onPaymentAdded).toHaveBeenCalledWith(40000));
  });

  it('Edge-case state: OrderExpenses does NOT enqueue duplicate offline mutation on server error while online', async () => {
    mockAddExpense.mockRejectedValue(new Error('Validation error from server'));

    render(
      <ToastProvider>
        <OrderExpenses orderId="ord-3" shopId="shop-1" totalBill={0} />
      </ToastProvider>
    );

    fireEvent.click(screen.getByText(/Cost & Profit Calculator/i));
    await waitFor(() => expect(mockGetOrderExpenses).toHaveBeenCalledWith('ord-3'));

    fireEvent.click(screen.getByRole('button', { name: /Add/i }));
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Guinea Brocade 5 yards/i), {
      target: { value: 'Thread spool' },
    });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '2000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));

    await waitFor(() => expect(mockAddExpense).toHaveBeenCalledTimes(1));
    expect(mockEnqueueOfflineMutation).not.toHaveBeenCalled();
  });
});

