import { useMemo, useState } from 'react';

import { useNotifications } from '@/lib/hooks/useNotifications';
import { getClientCookie, setClientCookie } from '@/lib/client-cookies';
import { isOverdue } from '@/lib/types';
import type { Order } from '@/lib/types';
import type { useData } from '@/contexts/DataContext';
import {
  computeOrderCashCollectedInRange,
  computeOrderCashSplitInRange,
  computeReceivablesSummary,
  getCalendarMonthBounds,
} from '@/lib/finance';

const ATTENTION_LIMIT = 4;

// Shared between the mobile and desktop Owner dashboards — same figures,
// same "Needs Attention" feed, two different layouts around them.
export function useOwnerDashboardData(orders: Order[], staffMembers: ReturnType<typeof useData>['staffMembers']) {
  // Persisted across refresh/logout/login — a hidden balance shouldn't
  // reveal itself just because the tab reloaded or the session changed.
  const [hideCollected, setHideCollected] = useState(() => getClientCookie('mtb_hide_collected') === '1');
  const [hideProjected, setHideProjected] = useState(() => getClientCookie('mtb_hide_projected') === '1');

  const toggleHideCollected = () => {
    setHideCollected((prev) => {
      const next = !prev;
      setClientCookie('mtb_hide_collected', next ? '1' : '0');
      return next;
    });
  };
  const toggleHideProjected = () => {
    setHideProjected((prev) => {
      const next = !prev;
      setClientCookie('mtb_hide_projected', next ? '1' : '0');
      return next;
    });
  };

  // Monthly collections: true cash-basis reset on the 1st of each calendar month.
  // Uses actual payment timestamps (payments ledger) with safe fallback for legacy orders.
  // Also tracks how much came from this month's orders vs earlier months' balances, plus
  // last month's total so the dashboard can explain month resets clearly in plain English.
  const {
    monthlyCollected,
    collectedFromThisMonthOrders,
    collectedFromEarlierOrders,
    lastMonthCollected,
    currentMonthLabel,
    lastMonthLabel,
  } = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    const { fromMs, toMs } = getCalendarMonthBounds(curYear, curMonth);

    const prevDate = new Date(curYear, curMonth - 1, 1);
    const prevBounds = getCalendarMonthBounds(prevDate.getFullYear(), prevDate.getMonth());

    let total = 0;
    let fromThisMonth = 0;
    let fromEarlier = 0;
    let prevTotal = 0;

    for (const order of orders) {
      const split = computeOrderCashSplitInRange(order, order.payments || [], fromMs, toMs);
      total += split.total;
      fromThisMonth += split.fromPeriodOrders;
      fromEarlier += split.fromEarlierOrders;

      prevTotal += computeOrderCashCollectedInRange(
        order,
        order.payments || [],
        prevBounds.fromMs,
        prevBounds.toMs
      );
    }

    return {
      monthlyCollected: total,
      collectedFromThisMonthOrders: fromThisMonth,
      collectedFromEarlierOrders: fromEarlier,
      lastMonthCollected: prevTotal,
      currentMonthLabel: now.toLocaleDateString('en-US', { month: 'short' }),
      lastMonthLabel: prevDate.toLocaleDateString('en-US', { month: 'short' }),
    };
  }, [orders]);

  const lifetimeCollected = useMemo(() => orders.reduce((sum, o) => sum + (o.depositPaid || 0), 0), [orders]);

  // Primary collected figure on dashboard reflects the active calendar month (cash basis)
  const collected = monthlyCollected;

  const monthlyRevenue = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    return orders.filter(o => {
      const d = new Date(o.createdAt || new Date());
      return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
    }).reduce((sum, o) => sum + o.totalBill, 0);
  }, [orders]);

  // Always-on receivables: NEVER resets on the 1st and NEVER hides delivered-on-credit debt.
  const receivables = useMemo(() => computeReceivablesSummary(orders), [orders]);
  const projected = receivables.totalOutstanding;

  // Strictly overdue active orders — matches Production Board `?op=overdue` 1-to-1
  const urgentCount = useMemo(() => {
    return orders.filter((o) => {
      if (o.status === 'Delivered') return false;
      return isOverdue(o);
    }).length;
  }, [orders]);

  const dueTodayCount = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    return orders.filter((o) => {
      if (!o.dueDate || o.status === 'Delivered') return false;
      const d = new Date(o.dueDate);
      if (Number.isNaN(d.getTime())) return false;
      const dueStr = d.toISOString().split('T')[0];
      return dueStr === todayStr;
    }).length;
  }, [orders]);

  const teamSnapshot = useMemo(() => {
    return staffMembers
      .filter((s) => s.role === 'Staff')
      .map((staff) => {
        const assigned = orders.filter((o) => o.assignedTo === staff.uid);
        const active = assigned.filter((o) => o.status === 'Cutting' || o.status === 'Sewing' || o.status === 'Ready').length;
        const overdue = assigned.filter((o) => o.status !== 'Delivered' && isOverdue(o)).length;
        const completed = assigned.filter((o) => o.status === 'Delivered').length;
        return { staff, active, overdue, completed };
      });
  }, [orders, staffMembers]);

  // Same source as the bell/full Notifications page, so this list can
  // never drift out of sync with what's shown there — just the
  // needs-action tones (alert/warning), capped short so this section
  // can't grow into a second scrolling page on its own; "See all" covers
  // the rest via the real Notifications page instead of listing them here.
  const { notifications } = useNotifications();
  const attentionItems = useMemo(
    () => notifications.filter((n) => n.tone !== 'info'),
    [notifications]
  );
  const visibleAttentionItems = attentionItems.slice(0, ATTENTION_LIMIT);
  const hasMoreAttentionItems = attentionItems.length > ATTENTION_LIMIT;

  const uncutFabricsCount = useMemo(
    () => orders.filter((o) => o.status === 'Documented').length,
    [orders]
  );

  const inProductionCount = useMemo(
    () => orders.filter((o) => o.status === 'Cutting' || o.status === 'Sewing').length,
    [orders]
  );

  const readyCount = useMemo(
    () => orders.filter((o) => o.status === 'Ready').length,
    [orders]
  );

  const debtTotal = useMemo(
    () => orders.reduce((sum, o) => sum + Math.max(0, o.totalBill - o.depositPaid), 0),
    [orders]
  );

  const debtorsCount = useMemo(
    () => orders.filter((o) => o.totalBill > o.depositPaid).length,
    [orders]
  );

  return {
    hideCollected,
    hideProjected,
    toggleHideCollected,
    toggleHideProjected,
    collected,
    monthlyCollected,
    collectedFromThisMonthOrders,
    collectedFromEarlierOrders,
    lastMonthCollected,
    currentMonthLabel,
    lastMonthLabel,
    lifetimeCollected,
    monthlyRevenue,
    projected,
    urgentCount,
    dueTodayCount,
    uncutFabricsCount,
    inProductionCount,
    readyCount,
    debtTotal,
    debtorsCount,
    teamSnapshot,
    visibleAttentionItems,
    hasMoreAttentionItems,
  };
}
