'use client';

import { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Avatar from '@/components/ui/Avatar/Avatar';
import Symbol from '@/components/ui/Symbol/Symbol';
import MoneyInput from '@/components/ui/MoneyInput/MoneyInput';
import Select from '@/components/ui/Select/Select';
import WhatsappIcon from '@/components/ui/WhatsappIcon/WhatsappIcon';
import EmptyState from '@/components/ui/EmptyState/EmptyState';
import {
  formatCurrency,
  formatPhone,
  getWhatsAppLink,
  getTelLink,
} from '@/lib/formatters';
import { STATUS_CONFIG } from '@/lib/constants';
import { ROUTES } from '@/lib/routes';
import { APP_CONFIG } from '@/lib/config';
import type { Order, Customer, PaymentMethod } from '@/lib/types';
import styles from './DesktopCollectionsWorkspace.module.css';

export interface DesktopDebtorOrder {
  order: Order;
  customer: Customer;
  balance: number;
}

export type DesktopCollectionFilter =
  | 'all'
  | 'out_of_shop'
  | 'ready'
  | 'in_production'
  | 'overdue';

export type DesktopCollectionSort = 'highest_balance' | 'overdue_first' | 'newest' | 'name';
export type ReminderTone = 'gentle' | 'pickup' | 'firm';

interface ClientRollup {
  customer: Customer;
  orders: DesktopDebtorOrder[];
  totalBalance: number;
  totalBill: number;
  totalPaid: number;
  hasOutOfShop: boolean;
  hasReady: boolean;
  maxOverdueDays: number;
}

function getDaysOverdue(order: Order): number {
  const refDateStr = order.dueDate || (order.status === 'Delivered' ? order.updatedAt || order.createdAt : '');
  if (!refDateStr) return 0;
  const d = new Date(refDateStr);
  if (isNaN(d.getTime())) return 0;
  const diffMs = Date.now() - d.getTime();
  return diffMs > 0 ? Math.floor(diffMs / 86_400_000) : 0;
}

function getAgingBadge(order: Order): { label: string; tone: 'danger' | 'warn' | 'neutral' } | null {
  const overdueDays = getDaysOverdue(order);
  if (order.status === 'Delivered') {
    return {
      label: overdueDays > 0 ? `Out of shop · ${overdueDays}d` : 'Out of shop',
      tone: 'danger',
    };
  }
  if (overdueDays > 0) {
    return { label: `${overdueDays}d overdue`, tone: 'danger' };
  }
  if (order.status === 'Ready') {
    return { label: 'Ready for pickup', tone: 'warn' };
  }
  if (order.dueDate) {
    const d = new Date(order.dueDate);
    if (!isNaN(d.getTime())) {
      const daysLeft = Math.ceil((d.getTime() - Date.now()) / 86_400_000);
      if (daysLeft >= 0 && daysLeft <= 3) {
        return {
          label: daysLeft === 0 ? 'Due today' : `Due in ${daysLeft}d`,
          tone: 'warn',
        };
      }
    }
  }
  return null;
}

function buildTonedReminder(
  debtor: DesktopDebtorOrder,
  tone: ReminderTone,
  shopName: string,
  currency: string
): string {
  const amount = formatCurrency(debtor.balance, currency);
  const receiptUrl = `https://${APP_CONFIG.domain}${ROUTES.receipt(debtor.order)}`;
  const itemLabel = debtor.order.styleName || debtor.order.orderDetails || 'bespoke order';

  if (tone === 'pickup') {
    return `Hello ${debtor.customer.fullName},\n\nGreat news from ${shopName} — your "${itemLabel}" is finished and ready for pickup!\n\nThe remaining balance is ${amount}. You can view your digital invoice here:\n${receiptUrl}\n\nPlease let us know when you will be coming in or if you prefer to transfer ahead of pickup. Thank you!`;
  }

  if (tone === 'firm') {
    return `Hello ${debtor.customer.fullName},\n\nThis is a follow-up from ${shopName} regarding the overdue balance of ${amount} on your "${itemLabel}".\n\nWe kindly ask that you settle this balance at your earliest convenience. Your live invoice & receipt link is below:\n${receiptUrl}\n\nPlease send confirmation once transferred so we can update your account. Thank you.`;
  }

  return `Hello ${debtor.customer.fullName},\n\nWarm greetings from ${shopName}.\n\nThis is a gentle update regarding the outstanding balance of ${amount} for your "${itemLabel}".\n\nYou can review your live digital invoice & receipt here:\n${receiptUrl}\n\nPlease let us know whenever it is convenient to settle. Thank you for your patronage!`;
}

function getDefaultTone(order: Order): ReminderTone {
  if (order.status === 'Delivered' || getDaysOverdue(order) > 3) return 'firm';
  if (order.status === 'Ready') return 'pickup';
  return 'gentle';
}

interface DesktopCollectionsWorkspaceProps {
  allDebtors: DesktopDebtorOrder[];
  currency: string;
  shopName: string;
  onRecordPayment: (
    debtor: DesktopDebtorOrder,
    amount: number,
    method: PaymentMethod,
    note: string
  ) => Promise<boolean>;
  onCopySuccess: () => void;
  onNoPhoneError: () => void;
}

export default function DesktopCollectionsWorkspace({
  allDebtors,
  currency,
  shopName,
  onRecordPayment,
  onCopySuccess,
  onNoPhoneError,
}: DesktopCollectionsWorkspaceProps) {
  const router = useRouter();

  const [filter, setFilter] = useState<DesktopCollectionFilter>('all');
  const [sortBy, setSortBy] = useState<DesktopCollectionSort>('highest_balance');
  const [groupMode, setGroupMode] = useState<'order' | 'client'>('order');
  const [search, setSearch] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  // Inline settlement form state
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('transfer');
  const [payNote, setPayNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 3-Tone WhatsApp reminder state
  const [reminderTone, setReminderTone] = useState<ReminderTone>('gentle');
  const [customMessage, setCustomMessage] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Aggregate Risk Metrics
  const metrics = useMemo(() => {
    let total = 0;
    let outOfShop = 0;
    let ready = 0;
    let inProduction = 0;
    let outOfShopCount = 0;
    let readyCount = 0;
    let inProductionCount = 0;
    let overdueCount = 0;
    const clientSet = new Set<string>();

    allDebtors.forEach((d) => {
      total += d.balance;
      clientSet.add(d.customer.id);
      if (d.order.status === 'Delivered') {
        outOfShop += d.balance;
        outOfShopCount += 1;
      } else if (d.order.status === 'Ready') {
        ready += d.balance;
        readyCount += 1;
      } else {
        inProduction += d.balance;
        inProductionCount += 1;
      }
      if (getDaysOverdue(d.order) > 0) {
        overdueCount += 1;
      }
    });

    const pct = (part: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

    return {
      total,
      clientCount: clientSet.size,
      outOfShop,
      outOfShopCount,
      outOfShopPct: pct(outOfShop),
      ready,
      readyCount,
      readyPct: pct(ready),
      inProduction,
      inProductionCount,
      inProductionPct: pct(inProduction),
      overdueCount,
    };
  }, [allDebtors]);

  // Filtered & sorted order rows
  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allDebtors
      .filter((d) => {
        if (filter === 'out_of_shop' && d.order.status !== 'Delivered') return false;
        if (filter === 'ready' && d.order.status !== 'Ready') return false;
        if (
          filter === 'in_production' &&
          (d.order.status === 'Delivered' || d.order.status === 'Ready')
        ) {
          return false;
        }
        if (filter === 'overdue' && getDaysOverdue(d.order) <= 0) return false;

        if (q) {
          const matchName = (d.customer.fullName || '').toLowerCase().includes(q);
          const matchPhone = (d.customer.whatsappNumber || '').toLowerCase().includes(q);
          const matchDetails = (d.order.orderDetails || '').toLowerCase().includes(q);
          const matchStyle = (d.order.styleName || '').toLowerCase().includes(q);
          return matchName || matchPhone || matchDetails || matchStyle;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'overdue_first') {
          const diff = getDaysOverdue(b.order) - getDaysOverdue(a.order);
          if (diff !== 0) return diff;
          return b.balance - a.balance;
        }
        if (sortBy === 'newest') {
          return new Date(b.order.createdAt).getTime() - new Date(a.order.createdAt).getTime();
        }
        if (sortBy === 'name') {
          return a.customer.fullName.localeCompare(b.customer.fullName);
        }
        return b.balance - a.balance;
      });
  }, [allDebtors, filter, search, sortBy]);

  // Grouped Client Rollups (Upgrade 3)
  const clientRollups = useMemo((): ClientRollup[] => {
    const map = new Map<string, ClientRollup>();
    filteredOrders.forEach((item) => {
      const key = item.customer.id;
      const existing = map.get(key);
      const overdue = getDaysOverdue(item.order);
      if (existing) {
        existing.orders.push(item);
        existing.totalBalance += item.balance;
        existing.totalBill += item.order.totalBill || 0;
        existing.totalPaid += item.order.depositPaid || 0;
        if (item.order.status === 'Delivered') existing.hasOutOfShop = true;
        if (item.order.status === 'Ready') existing.hasReady = true;
        if (overdue > existing.maxOverdueDays) existing.maxOverdueDays = overdue;
      } else {
        map.set(key, {
          customer: item.customer,
          orders: [item],
          totalBalance: item.balance,
          totalBill: item.order.totalBill || 0,
          totalPaid: item.order.depositPaid || 0,
          hasOutOfShop: item.order.status === 'Delivered',
          hasReady: item.order.status === 'Ready',
          maxOverdueDays: overdue,
        });
      }
    });

    const list = Array.from(map.values());
    list.sort((a, b) => {
      if (sortBy === 'overdue_first') {
        const diff = b.maxOverdueDays - a.maxOverdueDays;
        if (diff !== 0) return diff;
        return b.totalBalance - a.totalBalance;
      }
      if (sortBy === 'name') {
        return a.customer.fullName.localeCompare(b.customer.fullName);
      }
      return b.totalBalance - a.totalBalance;
    });
    return list;
  }, [filteredOrders, sortBy]);

  // Active selected debtor for Sticky Right Rail
  const activeDebtor = useMemo(() => {
    if (filteredOrders.length === 0) return null;
    if (selectedOrderId) {
      const found = filteredOrders.find((d) => d.order.id === selectedOrderId);
      if (found) return found;
    }
    return filteredOrders[0];
  }, [filteredOrders, selectedOrderId]);

  // Sibling unpaid orders for the same client (for quick switching inside right rail)
  const siblingClientOrders = useMemo(() => {
    if (!activeDebtor) return [];
    return allDebtors.filter((d) => d.customer.id === activeDebtor.customer.id);
  }, [allDebtors, activeDebtor]);

  const siblingTotalBalance = useMemo(
    () => siblingClientOrders.reduce((sum, d) => sum + d.balance, 0),
    [siblingClientOrders]
  );

  // Sync payment form & default reminder tone whenever activeDebtor changes
  useEffect(() => {
    if (!activeDebtor) {
      setPayAmount('');
      setPayNote('');
      setCustomMessage('');
      return;
    }
    setPayAmount(String(activeDebtor.balance));
    setPayMethod('transfer');
    setPayNote('');
    const nextTone = getDefaultTone(activeDebtor.order);
    setReminderTone(nextTone);
    setCustomMessage(buildTonedReminder(activeDebtor, nextTone, shopName, currency));
  }, [activeDebtor, shopName, currency]);

  const handleToneSwitch = (tone: ReminderTone) => {
    setReminderTone(tone);
    if (activeDebtor) {
      setCustomMessage(buildTonedReminder(activeDebtor, tone, shopName, currency));
    }
  };

  const handleSendWhatsApp = () => {
    if (!activeDebtor) return;
    if (!activeDebtor.customer.whatsappNumber) {
      onNoPhoneError();
      return;
    }
    const text =
      customMessage.trim() || buildTonedReminder(activeDebtor, reminderTone, shopName, currency);
    window.open(getWhatsAppLink(activeDebtor.customer.whatsappNumber, text), '_blank');
  };

  const handleCopyText = () => {
    if (!activeDebtor) return;
    const text =
      customMessage.trim() || buildTonedReminder(activeDebtor, reminderTone, shopName, currency);
    navigator.clipboard?.writeText(text);
    setCopiedId(activeDebtor.order.id);
    onCopySuccess();
    setTimeout(() => {
      setCopiedId((prev) => (prev === activeDebtor.order.id ? null : prev));
    }, 2200);
  };

  const handleExportCsv = () => {
    const header = ['Client', 'Phone', 'Order', 'Stage', 'Total Bill', 'Paid', 'Balance Due', 'Due Date'];
    const escape = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const rows = filteredOrders.map((d) => [
      escape(d.customer.fullName),
      escape(d.customer.whatsappNumber || ''),
      escape(d.order.styleName || d.order.orderDetails || ''),
      escape(d.order.status),
      d.order.totalBill || 0,
      d.order.depositPaid || 0,
      d.balance,
      escape(d.order.dueDate ? d.order.dueDate.split('T')[0] : ''),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `collections-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const parsedPayAmount = parseInt(payAmount.replace(/[^0-9]/g, ''), 10) || 0;
  const overpayDelta = activeDebtor ? parsedPayAmount - activeDebtor.balance : 0;

  const handleSettleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDebtor) return;
    if (parsedPayAmount <= 0 || overpayDelta > 0) return;

    setIsSubmitting(true);
    const ok = await onRecordPayment(activeDebtor, parsedPayAmount, payMethod, payNote);
    setIsSubmitting(false);
    if (ok) {
      setPayNote('');
    }
  };

  const hasActiveFilters = filter !== 'all' || Boolean(search.trim());

  return (
    <div className={styles.workspace} aria-label="Desktop Collections Desk">
      {/* 1. Executive Header Band */}
      <header className={styles.headerBand}>
        <div className={styles.titleBlock}>
          <h1 className={styles.pageTitle}>Collections &amp; Balances</h1>
          <p className={styles.pageSubtitle}>
            Track unpaid workshop balances, send tailored WhatsApp reminders, and settle accounts
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryActionBtn}
            onClick={handleExportCsv}
            disabled={filteredOrders.length === 0}
          >
            <Symbol name="download" size={15} />
            <span>Export CSV</span>
          </button>

          <Link href={ROUTES.reconciliation} className={styles.secondaryActionBtn}>
            <Symbol name="receipt_long" size={15} />
            <span>Cash Book</span>
          </Link>

          <button
            type="button"
            className={styles.primaryActionBtn}
            onClick={() => router.push(ROUTES.orderNew)}
          >
            <Symbol name="add" size={16} />
            <span>New Order</span>
          </button>
        </div>
      </header>

      {/* 2. 4-Card Risk KPI Strip + Proportional Cash-Risk Meter */}
      <section className={styles.kpiBand} aria-label="Outstanding balance summary">
        <div className={styles.kpiGrid}>
          <button
            type="button"
            className={`${styles.kpiCard} ${filter === 'all' ? styles.kpiCardActive : ''}`}
            onClick={() => setFilter('all')}
          >
            <span className={styles.kpiLabel}>Total Outstanding</span>
            <strong className={styles.kpiValue}>{formatCurrency(metrics.total, currency)}</strong>
            <span className={styles.kpiMeta}>
              {metrics.clientCount} {metrics.clientCount === 1 ? 'client' : 'clients'} · {allDebtors.length}{' '}
              {allDebtors.length === 1 ? 'order' : 'orders'}
            </span>
          </button>

          <button
            type="button"
            className={`${styles.kpiCard} ${filter === 'out_of_shop' ? styles.kpiCardActiveDanger : ''}`}
            onClick={() => setFilter(filter === 'out_of_shop' ? 'all' : 'out_of_shop')}
          >
            <span className={styles.kpiLabel}>
              <span className={styles.dotDanger} />
              Out of Shop Risk
            </span>
            <strong className={`${styles.kpiValue} ${metrics.outOfShop > 0 ? styles.kpiValueDanger : ''}`}>
              {formatCurrency(metrics.outOfShop, currency)}
            </strong>
            <span className={styles.kpiMeta}>
              {metrics.outOfShopCount} delivered unpaid ({metrics.outOfShopPct}%)
            </span>
          </button>

          <button
            type="button"
            className={`${styles.kpiCard} ${filter === 'ready' ? styles.kpiCardActiveWarn : ''}`}
            onClick={() => setFilter(filter === 'ready' ? 'all' : 'ready')}
          >
            <span className={styles.kpiLabel}>
              <span className={styles.dotWarn} />
              Ready for Pickup
            </span>
            <strong className={styles.kpiValue}>{formatCurrency(metrics.ready, currency)}</strong>
            <span className={styles.kpiMeta}>
              {metrics.readyCount} finished garments ({metrics.readyPct}%)
            </span>
          </button>

          <button
            type="button"
            className={`${styles.kpiCard} ${filter === 'in_production' ? styles.kpiCardActive : ''}`}
            onClick={() => setFilter(filter === 'in_production' ? 'all' : 'in_production')}
          >
            <span className={styles.kpiLabel}>
              <span className={styles.dotIndigo} />
              In Production
            </span>
            <strong className={styles.kpiValue}>{formatCurrency(metrics.inProduction, currency)}</strong>
            <span className={styles.kpiMeta}>
              {metrics.inProductionCount} active orders ({metrics.inProductionPct}%)
            </span>
          </button>
        </div>

        {/* Upgrade 1: Proportional Cash-Risk Meter */}
        {metrics.total > 0 && (
          <div className={styles.riskMeterWrap} aria-label="Receivable risk breakdown">
            <div className={styles.riskMeterTrack}>
              {metrics.outOfShop > 0 && (
                <div
                  className={styles.riskBarDanger}
                  style={{ width: `${Math.max(metrics.outOfShopPct, 2)}%` }}
                  title={`Out of Shop: ${formatCurrency(metrics.outOfShop, currency)} (${metrics.outOfShopPct}%)`}
                />
              )}
              {metrics.ready > 0 && (
                <div
                  className={styles.riskBarWarn}
                  style={{ width: `${Math.max(metrics.readyPct, 2)}%` }}
                  title={`Ready for Pickup: ${formatCurrency(metrics.ready, currency)} (${metrics.readyPct}%)`}
                />
              )}
              {metrics.inProduction > 0 && (
                <div
                  className={styles.riskBarIndigo}
                  style={{ width: `${Math.max(metrics.inProductionPct, 2)}%` }}
                  title={`In Production: ${formatCurrency(metrics.inProduction, currency)} (${metrics.inProductionPct}%)`}
                />
              )}
            </div>
            <div className={styles.riskMeterLegend}>
              <span>
                <i className={styles.dotDanger} /> Out of Shop {metrics.outOfShopPct}%
              </span>
              <span>
                <i className={styles.dotWarn} /> Ready {metrics.readyPct}%
              </span>
              <span>
                <i className={styles.dotIndigo} /> In Production {metrics.inProductionPct}%
              </span>
            </div>
          </div>
        )}
      </section>

      {/* 3. Single-Row Control Bar */}
      <div className={styles.controlBar}>
        <div className={styles.filterTabs} role="tablist" aria-label="Balance status filters">
          {(
            [
              { id: 'all', label: 'All', count: allDebtors.length },
              { id: 'out_of_shop', label: 'Out of Shop', count: metrics.outOfShopCount, danger: true },
              { id: 'ready', label: 'Ready', count: metrics.readyCount },
              { id: 'in_production', label: 'In Production', count: metrics.inProductionCount },
              { id: 'overdue', label: 'Overdue', count: metrics.overdueCount, danger: true },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={filter === t.id}
              className={`${styles.filterTab} ${filter === t.id ? styles.filterTabActive : ''}`}
              onClick={() => setFilter(t.id)}
            >
              <span>{t.label}</span>
              <span
                className={`${styles.filterCount} ${'danger' in t && t.danger && t.count > 0 ? styles.filterCountDanger : ''}`}
              >
                {t.count}
              </span>
            </button>
          ))}
        </div>

        <div className={styles.controlRight}>
          <div className={styles.searchWrap}>
            <Symbol name="search" size={15} className={styles.searchIcon} />
            <input
              type="search"
              className={styles.searchInput}
              placeholder="Search client, phone, outfit…"
              aria-label="Search unpaid balances"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              autoComplete="off"
            />
            {search && (
              <button
                type="button"
                className={styles.clearBtn}
                onClick={() => setSearch('')}
                aria-label="Clear balance search"
              >
                <Symbol name="close" size={13} />
              </button>
            )}
          </div>

          <div className={styles.groupSwitch} role="group" aria-label="Group balances by">
            <button
              type="button"
              className={`${styles.groupSwitchBtn} ${groupMode === 'order' ? styles.groupSwitchActive : ''}`}
              onClick={() => setGroupMode('order')}
              aria-pressed={groupMode === 'order'}
            >
              By Order
            </button>
            <button
              type="button"
              className={`${styles.groupSwitchBtn} ${groupMode === 'client' ? styles.groupSwitchActive : ''}`}
              onClick={() => setGroupMode('client')}
              aria-pressed={groupMode === 'client'}
            >
              By Client
            </button>
          </div>

          <select
            aria-label="Sort unpaid balances"
            className={styles.sortSelect}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as DesktopCollectionSort)}
          >
            <option value="highest_balance">Highest Balance</option>
            <option value="overdue_first">Overdue First</option>
            <option value="newest">Newest Orders</option>
            <option value="name">Client Name (A–Z)</option>
          </select>
        </div>
      </div>

      {/* 4. Master-Detail Split: Sortable Ledger + Sticky Settlement Rail */}
      <div className={styles.splitGrid}>
        <div className={styles.ledgerColumn}>
          {filteredOrders.length === 0 ? (
            <div className={styles.emptyCard}>
              <EmptyState
                icon={<Symbol name="check_circle" size={38} />}
                title={hasActiveFilters ? 'No matching balances' : 'All clear — zero outstanding debts'}
                description={
                  hasActiveFilters
                    ? 'Try clearing your search or switching to All to inspect other unpaid orders.'
                    : 'Every client order is 100% settled. Your workshop receivables are completely balanced.'
                }
                action={
                  hasActiveFilters
                    ? {
                        label: 'Reset Filters',
                        onClick: () => {
                          setFilter('all');
                          setSearch('');
                        },
                      }
                    : undefined
                }
              />
            </div>
          ) : groupMode === 'order' ? (
            <div className={styles.tableCard} role="table" aria-label="Unpaid orders ledger">
              <div className={styles.tableHeader} role="row">
                <span>Client &amp; Garment</span>
                <span>Stage &amp; Aging</span>
                <span>Paid Progress</span>
                <span className={styles.alignRight}>Balance Due</span>
              </div>

              <div className={styles.tableBody}>
                {filteredOrders.map((item) => {
                  const isSelected = activeDebtor?.order.id === item.order.id;
                  const stageConfig = STATUS_CONFIG[item.order.status] || {
                    label: item.order.status,
                    color: '#64748B',
                    bgColor: 'rgba(100,116,139,0.12)',
                  };
                  const aging = getAgingBadge(item.order);
                  const paid = item.order.depositPaid || 0;
                  const total = item.order.totalBill || paid + item.balance;
                  const paidPct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;

                  return (
                    <div
                      key={item.order.id}
                      role="button"
                      tabIndex={0}
                      className={`${styles.tableRow} ${isSelected ? styles.tableRowSelected : ''}`}
                      onClick={() => setSelectedOrderId(item.order.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedOrderId(item.order.id);
                        }
                      }}
                      aria-pressed={isSelected}
                    >
                      <div className={styles.clientCell}>
                        <Avatar name={item.customer.fullName} size="sm" shape="squircle" />
                        <div className={styles.clientText}>
                          <span className={styles.clientName}>{item.customer.fullName}</span>
                          <span className={styles.orderTitle}>
                            {item.order.styleName || item.order.orderDetails || 'Bespoke Garment'}
                          </span>
                        </div>
                      </div>

                      <div className={styles.stageCell}>
                        <span
                          className={styles.stageBadge}
                          style={{ color: stageConfig.color, backgroundColor: stageConfig.bgColor }}
                        >
                          {stageConfig.label}
                        </span>
                        {aging && (
                          <span
                            className={`${styles.agingTag} ${
                              aging.tone === 'danger' ? styles.agingDanger : styles.agingWarn
                            }`}
                          >
                            {aging.label}
                          </span>
                        )}
                      </div>

                      <div className={styles.progressCell}>
                        <div className={styles.progressTop}>
                          <span>{paidPct}% paid</span>
                          <span className={styles.progressTotal}>
                            of {formatCurrency(total, currency)}
                          </span>
                        </div>
                        <div className={styles.progressTrack}>
                          <div className={styles.progressFill} style={{ width: `${paidPct}%` }} />
                        </div>
                      </div>

                      <div className={styles.balanceCell}>
                        <strong className={styles.balanceValue}>
                          {formatCurrency(item.balance, currency)}
                        </strong>
                        <span className={styles.balancePaidSub}>
                          Paid {formatCurrency(paid, currency)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className={styles.tableCard} role="table" aria-label="Client rollup balances">
              <div className={styles.tableHeader} role="row">
                <span>Client</span>
                <span>Unpaid Orders</span>
                <span>Combined Progress</span>
                <span className={styles.alignRight}>Total Due</span>
              </div>

              <div className={styles.tableBody}>
                {clientRollups.map((rollup) => {
                  const isSelected = activeDebtor?.customer.id === rollup.customer.id;
                  const paidPct =
                    rollup.totalBill > 0
                      ? Math.min(100, Math.round((rollup.totalPaid / rollup.totalBill) * 100))
                      : 0;

                  return (
                    <div
                      key={rollup.customer.id}
                      role="button"
                      tabIndex={0}
                      className={`${styles.tableRow} ${isSelected ? styles.tableRowSelected : ''}`}
                      onClick={() => setSelectedOrderId(rollup.orders[0].order.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedOrderId(rollup.orders[0].order.id);
                        }
                      }}
                      aria-pressed={isSelected}
                    >
                      <div className={styles.clientCell}>
                        <Avatar name={rollup.customer.fullName} size="sm" shape="squircle" />
                        <div className={styles.clientText}>
                          <span className={styles.clientName}>{rollup.customer.fullName}</span>
                          <span className={styles.orderTitle}>
                            {rollup.customer.whatsappNumber
                              ? formatPhone(rollup.customer.whatsappNumber)
                              : 'No phone on file'}
                          </span>
                        </div>
                      </div>

                      <div className={styles.stageCell}>
                        <span className={styles.orderCountPill}>
                          {rollup.orders.length} {rollup.orders.length === 1 ? 'order' : 'orders'}
                        </span>
                        {rollup.hasOutOfShop && (
                          <span className={`${styles.agingTag} ${styles.agingDanger}`}>
                            Out of shop
                          </span>
                        )}
                      </div>

                      <div className={styles.progressCell}>
                        <div className={styles.progressTop}>
                          <span>{paidPct}% paid</span>
                          <span className={styles.progressTotal}>
                            of {formatCurrency(rollup.totalBill, currency)}
                          </span>
                        </div>
                        <div className={styles.progressTrack}>
                          <div className={styles.progressFill} style={{ width: `${paidPct}%` }} />
                        </div>
                      </div>

                      <div className={styles.balanceCell}>
                        <strong className={styles.balanceValue}>
                          {formatCurrency(rollup.totalBalance, currency)}
                        </strong>
                        <span className={styles.balancePaidSub}>
                          Paid {formatCurrency(rollup.totalPaid, currency)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Right Settlement & Follow-Up Rail */}
        <aside className={styles.settlementRail} aria-label="Settlement and Reminder Rail">
          {!activeDebtor ? (
            <div className={styles.emptyRail}>
              <div className={styles.emptyRailIcon}>
                <Symbol name="account_balance_wallet" size={26} />
              </div>
              <h3 className={styles.emptyRailTitle}>Settlement Desk Ready</h3>
              <p className={styles.emptyRailDesc}>
                Select any unpaid order or client row on the left to record a payment or send a tailored WhatsApp reminder.
              </p>
            </div>
          ) : (
            <>
              {/* Rail Header */}
              <div className={styles.railHeader}>
                <div className={styles.railClientHead}>
                  <Avatar name={activeDebtor.customer.fullName} size="md" shape="squircle" />
                  <div className={styles.railClientMeta}>
                    <Link
                      href={ROUTES.customerDetail(activeDebtor.customer)}
                      className={styles.railClientLink}
                    >
                      {activeDebtor.customer.fullName}
                    </Link>
                    <Link
                      href={ROUTES.productionOrder(activeDebtor.order)}
                      className={styles.railOrderLink}
                    >
                      {activeDebtor.order.styleName || activeDebtor.order.orderDetails || 'View Order'}
                    </Link>
                  </div>
                </div>

                <div className={styles.railIconActions}>
                  {activeDebtor.customer.whatsappNumber && (
                    <a
                      href={getTelLink(activeDebtor.customer.whatsappNumber)}
                      className={styles.railIconBtn}
                      title={`Call ${activeDebtor.customer.fullName}`}
                      aria-label={`Call ${activeDebtor.customer.fullName}`}
                    >
                      <Symbol name="call" size={15} />
                    </a>
                  )}
                  <Link
                    href={ROUTES.receipt(activeDebtor.order)}
                    className={styles.railIconBtn}
                    title="Open digital receipt"
                    aria-label="Open digital receipt"
                  >
                    <Symbol name="receipt" size={15} />
                  </Link>
                </div>
              </div>

              <div className={styles.railScroll}>
                {/* Multi-Order Client Switcher */}
                {siblingClientOrders.length > 1 && (
                  <div className={styles.siblingWrap}>
                    <div className={styles.sectionHeaderRow}>
                      <span className={styles.sectionCap}>
                        {siblingClientOrders.length} unpaid orders
                      </span>
                      <span className={styles.siblingTotal}>
                        {formatCurrency(siblingTotalBalance, currency)} combined
                      </span>
                    </div>
                    <div className={styles.siblingPills}>
                      {siblingClientOrders.map((sib) => (
                        <button
                          key={sib.order.id}
                          type="button"
                          className={`${styles.siblingPill} ${sib.order.id === activeDebtor.order.id ? styles.siblingPillActive : ''}`}
                          onClick={() => setSelectedOrderId(sib.order.id)}
                        >
                          <span>{sib.order.styleName || `#${sib.order.id.slice(0, 4)}`}</span>
                          <strong>{formatCurrency(sib.balance, currency)}</strong>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Ledger Breakdown */}
                <div className={styles.ledgerBox}>
                  <div className={styles.ledgerRow}>
                    <span>Total Bill</span>
                    <span>{formatCurrency(activeDebtor.order.totalBill, currency)}</span>
                  </div>
                  <div className={styles.ledgerRow}>
                    <span>Already Paid</span>
                    <span>{formatCurrency(activeDebtor.order.depositPaid || 0, currency)}</span>
                  </div>
                  <div className={styles.ledgerDivider} />
                  <div className={styles.ledgerTotalRow}>
                    <span>Balance Due</span>
                    <strong>{formatCurrency(activeDebtor.balance, currency)}</strong>
                  </div>
                </div>

                {/* Store Credit Callout */}
                {Boolean(activeDebtor.customer.wallet_balance && activeDebtor.customer.wallet_balance > 0) && (
                  <div className={styles.creditBanner}>
                    <div className={styles.creditText}>
                      <Symbol name="account_balance_wallet" size={15} />
                      <span>
                        {formatCurrency(activeDebtor.customer.wallet_balance || 0, currency)} store credit available
                      </span>
                    </div>
                    <button
                      type="button"
                      className={styles.creditApplyBtn}
                      onClick={() => {
                        const usable = Math.min(
                          activeDebtor.customer.wallet_balance || 0,
                          activeDebtor.balance
                        );
                        setPayAmount(String(usable));
                        setPayMethod('store_credit');
                        setPayNote('Applied from customer store credit');
                      }}
                    >
                      Apply Credit
                    </button>
                  </div>
                )}

                {/* Inline Record Payment Form */}
                <form onSubmit={handleSettleSubmit} className={styles.settleForm}>
                  <div className={styles.sectionHeaderRow}>
                    <span className={styles.sectionCap}>Record Settlement</span>
                    <div className={styles.presetBtns}>
                      <button
                        type="button"
                        className={`${styles.presetBtn} ${payAmount === String(activeDebtor.balance) ? styles.presetBtnActive : ''}`}
                        onClick={() => setPayAmount(String(activeDebtor.balance))}
                      >
                        Full
                      </button>
                      <button
                        type="button"
                        className={`${styles.presetBtn} ${payAmount === String(Math.round(activeDebtor.balance / 2)) ? styles.presetBtnActive : ''}`}
                        onClick={() => setPayAmount(String(Math.round(activeDebtor.balance / 2)))}
                      >
                        50%
                      </button>
                    </div>
                  </div>

                  <div className={styles.payInputsGrid}>
                    <MoneyInput
                      label="Amount"
                      value={payAmount}
                      onChange={setPayAmount}
                      placeholder="25000"
                      required
                    />
                    <Select
                      label="Method"
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                      options={[
                        { value: 'transfer', label: 'Bank Transfer' },
                        { value: 'cash', label: 'Cash Drawer' },
                        { value: 'pos', label: 'POS Terminal' },
                        { value: 'store_credit', label: 'Store Credit' },
                      ]}
                    />
                  </div>

                  {overpayDelta > 0 && (
                    <div className={styles.overpayWarning} role="alert">
                      <span>
                        Exceeds balance by {formatCurrency(overpayDelta, currency)}.
                      </span>
                      <button
                        type="button"
                        className={styles.overpayFixBtn}
                        onClick={() => setPayAmount(String(activeDebtor.balance))}
                      >
                        Use exact balance
                      </button>
                    </div>
                  )}

                  <input
                    type="text"
                    className={styles.noteInput}
                    placeholder="Reference / note (e.g. GTBank transfer)…"
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                  />

                  <button
                    type="submit"
                    className={styles.recordPayBtn}
                    disabled={isSubmitting || parsedPayAmount <= 0 || overpayDelta > 0}
                  >
                    <Symbol name="payments" size={16} />
                    <span>{isSubmitting ? 'Recording…' : 'Record Payment'}</span>
                  </button>
                </form>

                {/* Upgrade 2: 3-Tone WhatsApp Reminder Section */}
                <div className={styles.reminderCard}>
                  <div className={styles.sectionHeaderRow}>
                    <span className={styles.sectionCap}>WhatsApp Reminder</span>
                    <div className={styles.toneSwitch} role="group" aria-label="Reminder message tone">
                      {(
                        [
                          { id: 'gentle', label: 'Gentle' },
                          { id: 'pickup', label: 'Pickup' },
                          { id: 'firm', label: 'Firm' },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          className={`${styles.toneBtn} ${reminderTone === t.id ? styles.toneBtnActive : ''}`}
                          onClick={() => handleToneSwitch(t.id)}
                          aria-pressed={reminderTone === t.id}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <textarea
                    className={styles.reminderPreview}
                    rows={4}
                    aria-label="WhatsApp reminder preview"
                    value={customMessage}
                    onChange={(e) => setCustomMessage(e.target.value)}
                  />

                  <div className={styles.reminderActions}>
                    <button
                      type="button"
                      className={styles.sendWaBtn}
                      onClick={handleSendWhatsApp}
                      disabled={!activeDebtor.customer.whatsappNumber}
                    >
                      <WhatsappIcon size={15} />
                      <span>
                        {activeDebtor.customer.whatsappNumber ? 'Send WhatsApp' : 'No Phone'}
                      </span>
                    </button>

                    <button
                      type="button"
                      className={styles.copyMsgBtn}
                      onClick={handleCopyText}
                    >
                      <Symbol
                        name={copiedId === activeDebtor.order.id ? 'check_circle' : 'content_copy'}
                        size={15}
                      />
                      <span>{copiedId === activeDebtor.order.id ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
