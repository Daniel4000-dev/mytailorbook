// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import type { Order, Customer } from '@/lib/types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span data-icon={name} />,
}));

vi.mock('@/components/ui/WhatsappIcon/WhatsappIcon', () => ({
  default: () => <span data-icon="whatsapp" />,
}));

vi.mock('@/components/ui/Avatar/Avatar', () => ({
  default: ({ name }: { name: string }) => <span>{name.charAt(0)}</span>,
}));

import DesktopCollectionsWorkspace, {
  type DesktopDebtorOrder,
} from '../../app/(app)/collections/_components/DesktopCollectionsWorkspace';

const VIP_CUSTOMER: Customer = {
  id: 'cust-vip',
  shopId: 'shop-1',
  fullName: 'Chief Emeka Okafor',
  whatsappNumber: '+2348031234567',
  gender: 'male',
  wallet_balance: 15000,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const READY_CUSTOMER: Customer = {
  id: 'cust-ready',
  shopId: 'shop-1',
  fullName: 'Amina Bello',
  whatsappNumber: '+2348097654321',
  gender: 'female',
  createdAt: '2026-01-02T00:00:00.000Z',
};

const RICH_DEBTORS: DesktopDebtorOrder[] = [
  {
    customer: VIP_CUSTOMER,
    balance: 60000,
    order: {
      id: 'ord-delivered-1',
      shopId: 'shop-1',
      customerId: 'cust-vip',
      customerName: 'Chief Emeka Okafor',
      styleName: 'Agbada 3-Piece',
      orderDetails: 'Gold embroidered Agbada',
      status: 'Delivered',
      totalBill: 150000,
      depositPaid: 90000,
      dueDate: '2026-12-01T00:00:00.000Z',
      createdAt: '2026-11-15T00:00:00.000Z',
    } as Order,
  },
  {
    customer: VIP_CUSTOMER,
    balance: 25000,
    order: {
      id: 'ord-sewing-2',
      shopId: 'shop-1',
      customerId: 'cust-vip',
      customerName: 'Chief Emeka Okafor',
      styleName: 'Senator Suit',
      orderDetails: 'Navy cashmere Senator',
      status: 'Sewing',
      totalBill: 75000,
      depositPaid: 50000,
      dueDate: '2026-12-20T00:00:00.000Z',
      createdAt: '2026-12-02T00:00:00.000Z',
    } as Order,
  },
  {
    customer: READY_CUSTOMER,
    balance: 30000,
    order: {
      id: 'ord-ready-3',
      shopId: 'shop-1',
      customerId: 'cust-ready',
      customerName: 'Amina Bello',
      styleName: 'Silk Kaftan',
      orderDetails: 'Emerald silk kaftan',
      status: 'Ready',
      totalBill: 80000,
      depositPaid: 50000,
      dueDate: '2026-12-12T00:00:00.000Z',
      createdAt: '2026-12-01T00:00:00.000Z',
    } as Order,
  },
];

describe('DesktopCollectionsWorkspace (Option B + 3 Upgrades)', () => {
  const onRecordPayment = vi.fn().mockResolvedValue(true);
  const onCopySuccess = vi.fn();
  const onNoPhoneError = vi.fn();

  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders Rich receivables with proportional risk bar, By Client rollup, 3-tone WhatsApp switcher, store credit, and settlement', async () => {
    render(
      <DesktopCollectionsWorkspace
        allDebtors={RICH_DEBTORS}
        currency="NGN"
        shopName="Royal Tailoring Workshop"
        onRecordPayment={onRecordPayment}
        onCopySuccess={onCopySuccess}
        onNoPhoneError={onNoPhoneError}
      />
    );

    // Upgrade 1: Proportional Cash-Risk Meter present
    expect(screen.getByLabelText('Receivable risk breakdown')).toBeTruthy();

    // Rail auto-selects highest-balance order (Chief Emeka Okafor - Agbada 3-Piece)
    const rail = screen.getByLabelText('Settlement and Reminder Rail');
    expect(rail.textContent).toContain('Chief Emeka Okafor');
    expect(rail.textContent).toContain('2 unpaid orders');
    expect(rail.textContent).toContain('combined');
    expect(rail.textContent).toContain('store credit available');

    // Overpayment extra-zero guard blocks accidental overpayment and offers 1-click reset
    const amountInput = screen.getByLabelText('Amount') as HTMLInputElement;
    fireEvent.change(amountInput, { target: { value: '600000' } });
    expect(screen.getByRole('alert').textContent).toContain('Exceeds balance');
    expect((screen.getByRole('button', { name: /Record Payment/i }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Use exact balance' }));
    expect(screen.queryByRole('alert')).toBeNull();

    // Upgrade 2: 3-tone WhatsApp reminder switcher updates preview text
    const preview = screen.getByLabelText('WhatsApp reminder preview') as HTMLTextAreaElement;
    expect(preview.value).toContain('follow-up'); // defaults to Firm for Delivered order
    fireEvent.click(screen.getByRole('button', { name: 'Gentle' }));
    expect(preview.value).toContain('gentle update');
    fireEvent.click(screen.getByRole('button', { name: 'Pickup' }));
    expect(preview.value).toContain('ready for pickup');

    // Apply store credit fills usable credit amount
    fireEvent.click(screen.getByRole('button', { name: 'Apply Credit' }));
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    await waitFor(() => {
      expect(onRecordPayment).toHaveBeenCalledWith(
        RICH_DEBTORS[0],
        15000,
        'store_credit',
        'Applied from customer store credit'
      );
    });

    // Upgrade 3: Switch to By Client rollup groups Chief Emeka's 2 orders
    fireEvent.click(screen.getByRole('button', { name: 'By Client' }));
    const rollupTable = screen.getByRole('table', { name: 'Client rollup balances' });
    expect(rollupTable.textContent).toContain('2 orders');
  });

  it('renders Sparse / Zero-Debt state cleanly without crashing', () => {
    render(
      <DesktopCollectionsWorkspace
        allDebtors={[]}
        currency="NGN"
        shopName="Royal Tailoring Workshop"
        onRecordPayment={onRecordPayment}
        onCopySuccess={onCopySuccess}
        onNoPhoneError={onNoPhoneError}
      />
    );

    expect(screen.getByText(/All clear — zero outstanding debts/i)).toBeTruthy();
    const rail = screen.getByLabelText('Settlement and Reminder Rail');
    expect(rail.textContent).toContain('Settlement Desk Ready');
  });

  it('handles Edge-Case / Corrupted data (missing phone, invalid due date) safely', () => {
    const edgeDebtors: DesktopDebtorOrder[] = [
      {
        customer: {
          id: 'cust-nophone',
          shopId: 'shop-1',
          fullName: 'Walk-in Client',
          whatsappNumber: '',
          gender: 'male',
          createdAt: '',
        },
        balance: 12000,
        order: {
          id: 'ord-edge-1',
          shopId: 'shop-1',
          customerId: 'cust-nophone',
          customerName: 'Walk-in Client',
          orderDetails: '',
          status: 'Documented',
          totalBill: 12000,
          depositPaid: 0,
          dueDate: 'invalid-date',
          createdAt: '',
        } as Order,
      },
    ];

    render(
      <DesktopCollectionsWorkspace
        allDebtors={edgeDebtors}
        currency="NGN"
        shopName="Test Shop"
        onRecordPayment={onRecordPayment}
        onCopySuccess={onCopySuccess}
        onNoPhoneError={onNoPhoneError}
      />
    );

    const rail = screen.getByLabelText('Settlement and Reminder Rail');
    expect(rail.textContent).toContain('Walk-in Client');
    expect(screen.getByRole('button', { name: 'No Phone' })).toBeTruthy();

    // Filter with no matches shows Reset Filters recovery
    fireEvent.change(screen.getByLabelText('Search unpaid balances'), {
      target: { value: 'zzzz-unmatched' },
    });
    expect(screen.getByRole('button', { name: 'Reset Filters' })).toBeTruthy();
  });
});
