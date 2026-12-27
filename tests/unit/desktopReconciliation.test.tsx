// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import type { Expense, Order } from '@/lib/types';
import type { DailyRegisterSummary } from '@/app/actions/reconciliation';

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span data-icon={name} />,
}));

import DesktopCashBookWorkspace, {
  type QuickExpensePreset,
} from '../../app/(app)/reconciliation/_components/DesktopCashBookWorkspace';

const PRESETS: QuickExpensePreset[] = [
  { label: 'Fuel (₦5,000)', amount: '5000', category: 'general', description: 'Generator Fuel', method: 'cash' },
  { label: 'Threads & Zips', amount: '3000', category: 'material', description: 'Sewing threads & zips', method: 'cash' },
  { label: 'Staff Pay', amount: '', category: 'labor', description: 'Tailor wage', method: 'transfer' },
  { label: 'Delivery Fare', amount: '2000', category: 'logistics', description: 'Delivery dispatch fare', method: 'cash' },
];

const RICH_ORDERS: Order[] = [
  {
    id: 'ord-1',
    shopId: 'shop-1',
    customerId: 'cust-1',
    customerName: 'Chidi Okafor',
    styleName: 'Senator 2-Piece',
    orderDetails: 'Navy Senator',
    status: 'Sewing',
    totalBill: 80000,
    depositPaid: 50000,
    createdAt: '2026-12-09T09:00:00.000Z',
  } as Order,
];

const RICH_EXPENSES: Expense[] = [
  {
    id: 'exp-1',
    shopId: 'shop-1',
    amount: 5000,
    category: 'general',
    description: 'Generator Fuel',
    date: '2026-12-10',
    method: 'cash',
    createdAt: '2026-12-10T08:00:00.000Z',
  },
  {
    id: 'exp-2',
    shopId: 'shop-1',
    amount: 12000,
    category: 'material',
    description: 'Cashmere lining & zips',
    date: '2026-12-10',
    method: 'transfer',
    orderId: 'ord-1',
    createdAt: '2026-12-10T09:30:00.000Z',
  },
];

const RICH_REGISTER: DailyRegisterSummary = {
  date: '2026-12-10',
  inflows: {
    showroom: { cash: 0, transfer: 0, pos: 0, total: 0, orderCount: 0 },
    bespoke: { cash: 30000, transfer: 50000, pos: 0, total: 80000, orderCount: 2 },
    total: 80000,
    drawerCashInflow: 30000,
    digitalInflow: 50000,
  },
  outflows: { drawerCashOutflow: 5000, transferOutflow: 12000, total: 17000, count: 2 },
  drawer: { expectedCash: 25000, cashInflow: 30000, cashOutflow: 5000 },
  payments: [
    {
      id: 'pay-1',
      orderId: 'ord-1',
      amount: 50000,
      method: 'transfer',
      channel: 'bespoke',
      customerName: 'Chidi Okafor',
      orderDetails: 'Senator 2-Piece',
      createdAt: '2026-12-10T10:00:00.000Z',
    },
    {
      id: 'pay-2',
      orderId: 'ord-2',
      amount: 30000,
      method: 'cash',
      channel: 'bespoke',
      customerName: 'Amina Bello',
      orderDetails: 'Silk Kaftan',
      createdAt: '2026-12-10T11:30:00.000Z',
    },
  ],
  expenses: RICH_EXPENSES,
};

describe('DesktopCashBookWorkspace (Cash Book & Daily Closing)', () => {
  const onPhysicalCountChange = vi.fn();
  const onDateChange = vi.fn();
  const onStepDate = vi.fn();
  const onOpenCreateExpense = vi.fn();
  const onEditExpense = vi.fn();
  const onDeleteExpense = vi.fn();
  const onShareSummary = vi.fn();

  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders Rich Cash Book with KPIs, expense/inflow tabs, filters, drawer closing, and preset triggers', () => {
    render(
      <DesktopCashBookWorkspace
        date="2026-12-10"
        todayStr="2026-12-10"
        yesterdayStr="2026-12-09"
        displayDateText="Today"
        currencySymbol="₦"
        expenses={RICH_EXPENSES}
        dailyRegister={RICH_REGISTER}
        orders={RICH_ORDERS}
        physicalCount="25000"
        onPhysicalCountChange={onPhysicalCountChange}
        reconcileStatus="balanced"
        drawerDiff={0}
        drawerCashInflow={30000}
        drawerCashOutflow={5000}
        expectedDrawerCash={25000}
        totalDayExpense={17000}
        transferExpenseTotal={12000}
        workshopPresets={PRESETS}
        isRefreshing={false}
        onDateChange={onDateChange}
        onStepDate={onStepDate}
        onOpenCreateExpense={onOpenCreateExpense}
        onEditExpense={onEditExpense}
        onDeleteExpense={onDeleteExpense}
        onShareSummary={onShareSummary}
      />
    );

    // KPI summary and balanced drawer verdict
    const rail = screen.getByLabelText('End-of-Day Closing Rail');
    expect(rail.textContent).toContain('Balanced');
    expect(rail.textContent).toContain('Drawer matches expected cash');

    // Linked order visible in Expenses ledger
    const table = screen.getByRole('table', { name: 'Daily expenses ledger' });
    expect(table.textContent).toContain('Chidi Okafor');

    // Category filter narrows to Fuel & Power only
    fireEvent.click(screen.getByRole('button', { name: 'Fuel & Power' }));
    expect(table.textContent).toContain('Generator Fuel');
    expect(table.textContent).not.toContain('Cashmere lining');

    // Switch to Payment Inflows tab
    fireEvent.click(screen.getByRole('tab', { name: /Payment Inflows/i }));
    const inflowsTable = screen.getByRole('table', { name: 'Daily payment inflows' });
    expect(inflowsTable.textContent).toContain('Amina Bello');

    // Preset click triggers pre-filled expense creation
    fireEvent.click(screen.getByRole('button', { name: /Fuel/i }));
    expect(onOpenCreateExpense).toHaveBeenCalledWith(PRESETS[0]);

    // Copy Closing Summary callback
    fireEvent.click(screen.getByRole('button', { name: /Copy Closing Summary/i }));
    expect(onShareSummary).toHaveBeenCalledTimes(1);
  });

  it('renders Sparse / Empty day cleanly without crashing', () => {
    render(
      <DesktopCashBookWorkspace
        date="2026-12-10"
        todayStr="2026-12-10"
        yesterdayStr="2026-12-09"
        displayDateText="Today"
        currencySymbol="₦"
        expenses={[]}
        dailyRegister={null}
        orders={[]}
        physicalCount=""
        onPhysicalCountChange={onPhysicalCountChange}
        reconcileStatus="awaiting"
        drawerDiff={0}
        drawerCashInflow={0}
        drawerCashOutflow={0}
        expectedDrawerCash={0}
        totalDayExpense={0}
        transferExpenseTotal={0}
        workshopPresets={PRESETS}
        isRefreshing={false}
        onDateChange={onDateChange}
        onStepDate={onStepDate}
        onOpenCreateExpense={onOpenCreateExpense}
        onEditExpense={onEditExpense}
        onDeleteExpense={onDeleteExpense}
        onShareSummary={onShareSummary}
      />
    );

    expect(screen.getByText(/No expenses logged for Today/i)).toBeTruthy();
    expect(screen.getByLabelText('End-of-Day Closing Rail').textContent).toContain('Awaiting Count');
  });

  it('handles Edge-Case / Shortfall variance and corrupted expense fields safely', () => {
    const edgeExpenses: Expense[] = [
      {
        id: 'exp-edge',
        shopId: 'shop-1',
        amount: 4500,
        category: 'unknown' as Expense['category'],
        description: '',
        date: '2026-12-10',
        createdAt: '',
      },
    ];

    render(
      <DesktopCashBookWorkspace
        date="2026-12-10"
        todayStr="2026-12-10"
        yesterdayStr="2026-12-09"
        displayDateText="Today"
        currencySymbol="₦"
        expenses={edgeExpenses}
        dailyRegister={null}
        orders={[]}
        physicalCount="1000"
        onPhysicalCountChange={onPhysicalCountChange}
        reconcileStatus="shortfall"
        drawerDiff={-3500}
        drawerCashInflow={0}
        drawerCashOutflow={4500}
        expectedDrawerCash={-4500}
        totalDayExpense={4500}
        transferExpenseTotal={0}
        workshopPresets={PRESETS}
        isRefreshing={true}
        onDateChange={onDateChange}
        onStepDate={onStepDate}
        onOpenCreateExpense={onOpenCreateExpense}
        onEditExpense={onEditExpense}
        onDeleteExpense={onDeleteExpense}
        onShareSummary={onShareSummary}
      />
    );

    const rail = screen.getByLabelText('End-of-Day Closing Rail');
    expect(rail.textContent).toContain('Drawer is short by -₦3,500');

    // Edit & Delete callbacks fire cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Edit expense' }));
    expect(onEditExpense).toHaveBeenCalledWith(edgeExpenses[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Delete expense' }));
    expect(onDeleteExpense).toHaveBeenCalledWith('exp-edge');
  });
});
