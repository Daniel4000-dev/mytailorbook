import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { renderHook, act } from '@testing-library/react';
import { useOwnerDashboardData } from '@/app/(app)/dashboard/_hooks/useOwnerDashboardData';
import type { Order } from '@/lib/types';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/hooks/useNotifications', () => ({
  useNotifications: () => ({
    notifications: [],
    unreadCount: 0,
    markAllAsRead: vi.fn(),
  }),
}));

describe('Monthly Finance Reset & Simplified Shop Expenses Suite', () => {
  const staffMembers: any[] = [
    { uid: 'staff-1', name: 'Kabiru Machinist', role: 'Staff', craftRole: 'tailor' },
  ];

  /* -------------------------------------------------------------------------
     1. Rich / Full Data: Monthly Collections vs Lifetime Totals
     ------------------------------------------------------------------------- */
  it('correctly calculates monthly collected figure resetting on calendar month while preserving lifetime totals', () => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();

    // 1 order created this month with deposit 50,000
    const thisMonthDate = new Date(currentYear, currentMonth, 10).toISOString();
    // 1 order created last month with deposit 75,000
    const lastMonthDate = new Date(currentYear, currentMonth - 1, 15).toISOString();

    const orders: Order[] = [
      {
        id: 'ord-current-1',
        shopId: 'shop-1',
        orderDetails: 'Navy Blue Senator Suit',
        totalBill: 80000,
        depositPaid: 50000,
        status: 'Cutting',
        priority: 'normal',
        createdAt: thisMonthDate,
        updatedAt: thisMonthDate,
        statusHistory: [],
      },
      {
        id: 'ord-past-1',
        shopId: 'shop-1',
        orderDetails: 'White Ceremonial Agbada',
        totalBill: 120000,
        depositPaid: 75000,
        status: 'Delivered',
        priority: 'normal',
        createdAt: lastMonthDate,
        updatedAt: lastMonthDate,
        statusHistory: [],
      },
    ];

    const { result } = renderHook(() => useOwnerDashboardData(orders, staffMembers));

    // Dashboard primary collected should ONLY reflect current month: 50,000
    expect(result.current.collected).toBe(50000);
    expect(result.current.monthlyCollected).toBe(50000);

    // Lifetime collected retains all historical orders: 50,000 + 75,000 = 125,000
    expect(result.current.lifetimeCollected).toBe(125000);

    // Monthly booked revenue for current month: 80,000
    expect(result.current.monthlyRevenue).toBe(80000);
  });

  /* -------------------------------------------------------------------------
     2. Sparse / Minimal Data: Month with Zero Orders
     ------------------------------------------------------------------------- */
  it('gracefully handles a brand new month with 0 orders, returning 0 for current month while keeping lifetime balance', () => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();

    // Only orders from 2 months ago
    const pastDate = new Date(currentYear, currentMonth - 2, 5).toISOString();
    const orders: Order[] = [
      {
        id: 'ord-old-1',
        shopId: 'shop-1',
        orderDetails: 'Kaftan Set',
        totalBill: 45000,
        depositPaid: 45000,
        status: 'Delivered',
        priority: 'normal',
        createdAt: pastDate,
        updatedAt: pastDate,
        statusHistory: [],
      },
    ];

    const { result } = renderHook(() => useOwnerDashboardData(orders, staffMembers));

    // Current month has 0 collections
    expect(result.current.collected).toBe(0);
    expect(result.current.monthlyCollected).toBe(0);

    // Lifetime balance remains 45,000
    expect(result.current.lifetimeCollected).toBe(45000);
  });

  /* -------------------------------------------------------------------------
     3. Edge Case: Order created in past month with payment recorded in current month
     ------------------------------------------------------------------------- */
  it('correctly credits payment made this month even when order was drafted in an earlier month', () => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();

    const pastDate = new Date(currentYear, currentMonth - 1, 20).toISOString();
    const currentMonthPaymentDate = new Date(currentYear, currentMonth, 3).toISOString();

    const orders: Order[] = [
      {
        id: 'ord-split-1',
        shopId: 'shop-1',
        orderDetails: '3-Piece Wedding Suit',
        totalBill: 150000,
        depositPaid: 70000,
        status: 'Sewing',
        priority: 'urgent',
        createdAt: pastDate,
        updatedAt: pastDate,
        statusHistory: [],
        payments: [
          {
            id: 'pay-past-1',
            amount: 30000,
            method: 'cash',
            recordedBy: 'user-1',
            recordedByName: 'Master Tailor',
            timestamp: pastDate,
          },
          {
            id: 'pay-this-month-1',
            amount: 40000,
            method: 'transfer',
            recordedBy: 'user-1',
            recordedByName: 'Master Tailor',
            timestamp: currentMonthPaymentDate,
          },
        ],
      },
    ];

    const { result } = renderHook(() => useOwnerDashboardData(orders, staffMembers));

    // Only the payment from current month (40,000) counts towards this month's collected
    expect(result.current.collected).toBe(40000);
    expect(result.current.monthlyCollected).toBe(40000);

    // All-time total includes both payments: 70,000
    expect(result.current.lifetimeCollected).toBe(70000);
  });
});
