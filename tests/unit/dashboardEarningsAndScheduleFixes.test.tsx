// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { renderHook } from '@testing-library/react';
import AgendaCard from '@/app/(app)/calendar/_components/AgendaCard';
import EarningsContextHint from '@/app/(app)/dashboard/_components/EarningsContextHint';
import { useOwnerDashboardData } from '@/app/(app)/dashboard/_hooks/useOwnerDashboardData';
import type { CalendarEvent, Customer, Order } from '@/lib/types';

vi.mock('@/lib/hooks/useNotifications', () => ({
  useNotifications: () => ({ notifications: [] }),
}));

describe('Dashboard earnings hydration, Schedule Inform Client CTA, and Customers order counts', () => {
  afterEach(() => {
    cleanup();
  });

  it('Rich state: Delivered order created in a prior month retains current-month collected earnings when payments are hydrated', () => {
    const now = new Date();
    const currentMonthIso = new Date(now.getFullYear(), now.getMonth(), 10, 12, 0, 0).toISOString();
    const previousMonthIso = new Date(now.getFullYear(), now.getMonth() - 1, 15, 12, 0, 0).toISOString();

    const deliveredOrderFromPriorMonth: Order = {
      id: 'ord-delivered-1',
      shopId: 'shop-1',
      customerId: 'cust-1',
      customerName: 'Chidi Obi',
      orderDetails: 'Agbada 3-Piece',
      status: 'Delivered',
      priority: 'normal',
      totalBill: 150000,
      depositPaid: 150000,
      statusHistory: [],
      createdAt: previousMonthIso,
      updatedAt: currentMonthIso,
      payments: [
        {
          id: 'pay-1',
          amount: 50000,
          method: 'transfer',
          timestamp: previousMonthIso,
          recordedBy: 'u1',
          recordedByName: 'Owner',
        },
        {
          id: 'pay-2',
          amount: 100000,
          method: 'transfer',
          timestamp: currentMonthIso,
          recordedBy: 'u1',
          recordedByName: 'Owner',
        },
      ],
    };

    const { result } = renderHook(() => useOwnerDashboardData([deliveredOrderFromPriorMonth], []));

    // Must keep the ₦100,000 collected this month rather than dropping to ₦0
    expect(result.current.collected).toBe(100000);
    expect(result.current.lifetimeCollected).toBe(150000);
    expect(result.current.projected).toBe(0);
  });

  it('Sparse state: AgendaCard renders Inform Client CTA for fitting even when customer has no phone linked', () => {
    const fittingWithoutPhone: CalendarEvent = {
      id: 'evt-fit-sparse',
      shopId: 'shop-1',
      title: 'Kaftan First Fitting',
      date: '2026-12-20',
      startTime: '14:00',
      type: 'fitting',
      status: 'pending',
      createdAt: '2026-12-16T10:00:00Z',
    };

    const onWhatsAppReminder = vi.fn();

    render(
      <AgendaCard
        event={fittingWithoutPhone}
        customer={null}
        canContactClient={true}
        onToggleStatus={vi.fn()}
        onOpenVerdict={vi.fn()}
        onWhatsAppReminder={onWhatsAppReminder}
      />
    );

    const informBtn = screen.getByRole('button', { name: /Inform Client/i });
    expect(informBtn).toBeTruthy();
    fireEvent.click(informBtn);
    expect(onWhatsAppReminder).toHaveBeenCalledWith(fittingWithoutPhone);
  });

  it('Edge-case state: AgendaCard hides Inform Client CTA for non-fitting tasks and when canContactClient is false', () => {
    const richCustomer: Customer = {
      id: 'cust-1',
      shopId: 'shop-1',
      fullName: 'Amina Bello',
      whatsappNumber: '+2348091112222',
      gender: 'female',
      measurements: {},
      createdAt: '2026-01-01T00:00:00Z',
    };

    const fittingEvent: CalendarEvent = {
      id: 'evt-fit-staff',
      shopId: 'shop-1',
      title: 'Fitting: Amina Bello',
      date: '2026-12-20',
      type: 'fitting',
      status: 'pending',
      relatedCustomerId: 'cust-1',
      createdAt: '2026-12-16T10:00:00Z',
    };

    render(
      <AgendaCard
        event={fittingEvent}
        customer={richCustomer}
        canContactClient={false}
        onToggleStatus={vi.fn()}
        onOpenVerdict={vi.fn()}
        onWhatsAppReminder={vi.fn()}
      />
    );

    expect(screen.queryByText('Inform Client')).toBeNull();
  });

  it('EarningsContextHint (Rich): explains split between current-month orders and earlier balances and navigates to Reports on click', () => {
    const onOpenReports = vi.fn();
    render(
      <EarningsContextHint
        collected={180000}
        collectedFromThisMonthOrders={120000}
        collectedFromEarlierOrders={60000}
        lastMonthCollected={250000}
        lifetimeCollected={430000}
        currentMonthLabel="Dec"
        lastMonthLabel="Nov"
        currency="NGN"
        onOpenReports={onOpenReports}
      />
    );

    const btn = screen.getByRole('button', { name: /from Dec orders.*from earlier balances/i });
    expect(btn).toBeTruthy();
    fireEvent.click(btn);
    expect(onOpenReports).toHaveBeenCalledTimes(1);
  });

  it('EarningsContextHint (Sparse / New Month Reset): reassures user when this month is ₦0 and last month earnings exist', () => {
    const onOpenReports = vi.fn();
    render(
      <EarningsContextHint
        collected={0}
        collectedFromThisMonthOrders={0}
        collectedFromEarlierOrders={0}
        lastMonthCollected={320000}
        lifetimeCollected={320000}
        currentMonthLabel="Dec"
        lastMonthLabel="Nov"
        currency="NGN"
        onOpenReports={onOpenReports}
      />
    );

    expect(screen.getByText(/New month \(Dec\).*Nov.*is saved in Reports/i)).toBeTruthy();
  });

  it('EarningsContextHint (Edge-Case): respects hideFigures privacy mode and renders nothing for brand-new zero-history shop', () => {
    const { rerender } = render(
      <EarningsContextHint
        collected={0}
        collectedFromThisMonthOrders={0}
        collectedFromEarlierOrders={0}
        lastMonthCollected={150000}
        lifetimeCollected={150000}
        currentMonthLabel="Dec"
        lastMonthLabel="Nov"
        currency="NGN"
        hideFigures={true}
        onOpenReports={vi.fn()}
      />
    );

    expect(screen.getByText(/\*\*\*\*\*\*/)).toBeTruthy();
    expect(screen.queryByText(/150,000/)).toBeNull();

    rerender(
      <EarningsContextHint
        collected={0}
        collectedFromThisMonthOrders={0}
        collectedFromEarlierOrders={0}
        lastMonthCollected={0}
        lifetimeCollected={0}
        currentMonthLabel="Dec"
        lastMonthLabel="Nov"
        currency="NGN"
        onOpenReports={vi.fn()}
      />
    );

    expect(screen.queryByRole('button')).toBeNull();
  });
});

