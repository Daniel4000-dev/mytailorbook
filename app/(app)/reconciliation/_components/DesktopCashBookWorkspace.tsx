'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import Symbol from '@/components/ui/Symbol/Symbol';
import EmptyState from '@/components/ui/EmptyState/EmptyState';
import { formatNumber } from '@/lib/formatters';
import { ROUTES } from '@/lib/routes';
import type { DailyRegisterSummary, PaymentEntrySummary } from '@/app/actions/reconciliation';
import type { Expense, ExpenseCategory, Order, PaymentMethod } from '@/lib/types';
import styles from './DesktopCashBookWorkspace.module.css';

const EXPENSE_CATEGORIES: {
  key: ExpenseCategory;
  shortLabel: string;
  icon: string;
}[] = [
  { key: 'material', shortLabel: 'Materials', icon: 'content_cut' },
  { key: 'general', shortLabel: 'Fuel & Power', icon: 'bolt' },
  { key: 'labor', shortLabel: 'Staff Wages', icon: 'payments' },
  { key: 'outsourced', shortLabel: 'Repairs', icon: 'build' },
  { key: 'logistics', shortLabel: 'Delivery', icon: 'local_shipping' },
];

export interface QuickExpensePreset {
  label: string;
  amount: string;
  category: ExpenseCategory;
  description: string;
  method: PaymentMethod;
}

interface DesktopCashBookWorkspaceProps {
  date: string;
  todayStr: string;
  yesterdayStr: string;
  displayDateText: string;
  currencySymbol: string;
  expenses: Expense[];
  dailyRegister: DailyRegisterSummary | null;
  orders: Order[];
  physicalCount: string;
  onPhysicalCountChange: (val: string) => void;
  reconcileStatus: 'awaiting' | 'balanced' | 'surplus' | 'shortfall';
  drawerDiff: number;
  drawerCashInflow: number;
  drawerCashOutflow: number;
  expectedDrawerCash: number;
  totalDayExpense: number;
  transferExpenseTotal: number;
  workshopPresets: QuickExpensePreset[];
  isRefreshing: boolean;
  onDateChange: (nextDate: string) => void;
  onStepDate: (deltaDays: number) => void;
  onOpenCreateExpense: (preset?: Partial<QuickExpensePreset>) => void;
  onEditExpense: (expense: Expense) => void;
  onDeleteExpense: (id: string) => void;
  onShareSummary: () => void;
}

function getMethodLabel(method?: PaymentMethod): string {
  if (method === 'transfer') return 'Transfer';
  if (method === 'pos') return 'POS';
  if (method === 'store_credit') return 'Store Credit';
  return 'Cash';
}

export default function DesktopCashBookWorkspace({
  date,
  todayStr,
  yesterdayStr,
  displayDateText,
  currencySymbol,
  expenses,
  dailyRegister,
  orders,
  physicalCount,
  onPhysicalCountChange,
  reconcileStatus,
  drawerDiff,
  drawerCashInflow,
  drawerCashOutflow,
  expectedDrawerCash,
  totalDayExpense,
  transferExpenseTotal,
  workshopPresets,
  isRefreshing,
  onDateChange,
  onStepDate,
  onOpenCreateExpense,
  onEditExpense,
  onDeleteExpense,
  onShareSummary,
}: DesktopCashBookWorkspaceProps) {
  const [ledgerTab, setLedgerTab] = useState<'expenses' | 'inflows'>('expenses');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | 'cash' | 'transfer' | 'pos'>('all');
  const [search, setSearch] = useState('');

  const payments: PaymentEntrySummary[] = useMemo(
    () => dailyRegister?.payments || [],
    [dailyRegister]
  );

  const totalInflows = dailyRegister?.inflows.total || 0;
  const digitalInflow = dailyRegister?.inflows.digitalInflow || 0;
  const netCashflow = totalInflows - totalDayExpense;

  const orderMap = useMemo(() => {
    const map = new Map<string, Order>();
    orders.forEach((o) => {
      if (o?.id) map.set(o.id, o);
    });
    return map;
  }, [orders]);

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      const m = e.method || 'cash';
      if (methodFilter !== 'all' && m !== methodFilter) return false;
      if (q) {
        const desc = (e.description || '').toLowerCase();
        const cat = EXPENSE_CATEGORIES.find((c) => c.key === e.category)?.shortLabel.toLowerCase() || '';
        const linked = e.orderId ? orderMap.get(e.orderId) : undefined;
        const client = (linked?.customerName || '').toLowerCase();
        return desc.includes(q) || cat.includes(q) || client.includes(q);
      }
      return true;
    });
  }, [expenses, categoryFilter, methodFilter, search, orderMap]);

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (methodFilter !== 'all' && p.method !== methodFilter) return false;
      if (q) {
        const name = (p.customerName || '').toLowerCase();
        const details = (p.orderDetails || '').toLowerCase();
        const note = (p.referenceNote || '').toLowerCase();
        return name.includes(q) || details.includes(q) || note.includes(q);
      }
      return true;
    });
  }, [payments, methodFilter, search]);

  const handleExportCsv = () => {
    const escape = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const header = ['Date', 'Type', 'Category / Channel', 'Description / Client', 'Method', 'Amount'];
    const inflowRows = payments.map((p) => [
      escape(date),
      escape('Inflow'),
      escape(p.channel === 'pos_counter' ? 'Showroom POS' : 'Bespoke Order'),
      escape(`${p.customerName || 'Client'} - ${p.orderDetails || p.referenceNote || 'Payment'}`),
      escape(getMethodLabel(p.method)),
      p.amount,
    ]);
    const expenseRows = expenses.map((e) => [
      escape(e.date || date),
      escape('Expense'),
      escape(EXPENSE_CATEGORIES.find((c) => c.key === e.category)?.shortLabel || e.category),
      escape(e.description || 'Workshop Expense'),
      escape(getMethodLabel(e.method)),
      -Math.abs(e.amount),
    ]);
    const csv = [header.join(','), ...inflowRows.map((r) => r.join(',')), ...expenseRows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cash-book-${date}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusBadge = (() => {
    if (reconcileStatus === 'balanced') return { label: 'Balanced', tone: 'balanced' as const };
    if (reconcileStatus === 'surplus') return { label: `Surplus +${currencySymbol}${formatNumber(drawerDiff)}`, tone: 'surplus' as const };
    if (reconcileStatus === 'shortfall') return { label: `Shortfall -${currencySymbol}${formatNumber(Math.abs(drawerDiff))}`, tone: 'shortfall' as const };
    return { label: 'Awaiting Count', tone: 'awaiting' as const };
  })();

  return (
    <div className={styles.workspace} aria-label="Desktop Cash Book Workspace">
      {/* 1. Executive Header Band */}
      <header className={styles.headerBand}>
        <div className={styles.titleBlock}>
          <div className={styles.titleRow}>
            <h1 className={styles.pageTitle}>Cash Book &amp; Daily Closing</h1>
            {isRefreshing && <span className={styles.syncPill}>Syncing…</span>}
          </div>
          <p className={styles.pageSubtitle}>
            Daily workshop collections, petty cash expenses, and end-of-day drawer reconciliation
          </p>
        </div>

        <div className={styles.headerActions}>
          <div className={styles.dateStepper}>
            <button
              type="button"
              className={styles.dateStepBtn}
              onClick={() => onStepDate(-1)}
              aria-label="Previous day"
            >
              <Symbol name="chevron_left" size={17} />
            </button>

            <label className={styles.dateDisplayLabel}>
              <span className={styles.dateDisplayText}>{displayDateText}</span>
              <input
                type="date"
                aria-label="Select cash book date"
                className={styles.hiddenDateInput}
                value={date}
                onChange={(e) => {
                  if (e.target.value) onDateChange(e.target.value);
                }}
              />
            </label>

            <button
              type="button"
              className={styles.dateStepBtn}
              onClick={() => onStepDate(1)}
              aria-label="Next day"
            >
              <Symbol name="chevron_right" size={17} />
            </button>
          </div>

          <button
            type="button"
            className={`${styles.quickDatePill} ${date === yesterdayStr ? styles.quickDatePillActive : ''}`}
            onClick={() => onDateChange(yesterdayStr)}
          >
            Yesterday
          </button>
          <button
            type="button"
            className={`${styles.quickDatePill} ${date === todayStr ? styles.quickDatePillActive : ''}`}
            onClick={() => onDateChange(todayStr)}
          >
            Today
          </button>

          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={handleExportCsv}
            disabled={expenses.length === 0 && payments.length === 0}
          >
            <Symbol name="receipt_long" size={15} />
            <span>Export CSV</span>
          </button>

          <button type="button" className={styles.primaryBtn} onClick={() => onOpenCreateExpense()}>
            <Symbol name="add" size={16} />
            <span>Log Expense</span>
          </button>
        </div>
      </header>

      {/* 2. 4-Card Daily Cashflow Strip */}
      <section className={styles.kpiGrid} aria-label="Daily cashflow summary">
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Total Inflows</span>
          <strong className={`${styles.kpiValue} ${styles.valPositive}`}>
            +{currencySymbol}{formatNumber(totalInflows)}
          </strong>
          <span className={styles.kpiMeta}>
            Cash {currencySymbol}{formatNumber(drawerCashInflow)} · Digital {currencySymbol}{formatNumber(digitalInflow)}
          </span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Total Expenses</span>
          <strong className={`${styles.kpiValue} ${totalDayExpense > 0 ? styles.valNegative : ''}`}>
            -{currencySymbol}{formatNumber(totalDayExpense)}
          </strong>
          <span className={styles.kpiMeta}>
            Cash {currencySymbol}{formatNumber(drawerCashOutflow)} · Transfer {currencySymbol}{formatNumber(transferExpenseTotal)}
          </span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Net Day Cashflow</span>
          <strong className={`${styles.kpiValue} ${netCashflow >= 0 ? styles.valPositive : styles.valNegative}`}>
            {netCashflow >= 0 ? '+' : '-'}{currencySymbol}{formatNumber(Math.abs(netCashflow))}
          </strong>
          <span className={styles.kpiMeta}>
            {payments.length} {payments.length === 1 ? 'inflow' : 'inflows'} · {expenses.length}{' '}
            {expenses.length === 1 ? 'expense' : 'expenses'}
          </span>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiTopRow}>
            <span className={styles.kpiLabel}>Expected Cash in Drawer</span>
            <span className={`${styles.statusPill} ${styles[`tone_${statusBadge.tone}`]}`}>
              {statusBadge.label}
            </span>
          </div>
          <strong className={styles.kpiValue}>
            {expectedDrawerCash < 0 ? '-' : ''}{currencySymbol}{formatNumber(Math.abs(expectedDrawerCash))}
          </strong>
          <span className={styles.kpiMeta}>Physical drawer cash balance</span>
        </div>
      </section>

      {/* 3. Main 2-Column Split (Daily Ledger + Sticky Closing Rail) */}
      <div className={styles.splitGrid}>
        <div className={styles.ledgerColumn}>
          {/* Control Bar */}
          <div className={styles.controlBar}>
            <div className={styles.tabSwitch} role="tablist" aria-label="Cash book ledger view">
              <button
                type="button"
                role="tab"
                aria-selected={ledgerTab === 'expenses'}
                className={`${styles.tabBtn} ${ledgerTab === 'expenses' ? styles.tabBtnActive : ''}`}
                onClick={() => setLedgerTab('expenses')}
              >
                <span>Expenses</span>
                <span className={styles.tabCount}>{expenses.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={ledgerTab === 'inflows'}
                className={`${styles.tabBtn} ${ledgerTab === 'inflows' ? styles.tabBtnActive : ''}`}
                onClick={() => setLedgerTab('inflows')}
              >
                <span>Payment Inflows</span>
                <span className={styles.tabCount}>{payments.length}</span>
              </button>
            </div>

            <div className={styles.controlFilters}>
              <div className={styles.searchWrap}>
                <Symbol name="search" size={15} className={styles.searchIcon} />
                <input
                  type="search"
                  className={styles.searchInput}
                  placeholder={ledgerTab === 'expenses' ? 'Search expenses…' : 'Search client or order…'}
                  aria-label="Search daily ledger"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    type="button"
                    className={styles.clearBtn}
                    onClick={() => setSearch('')}
                    aria-label="Clear ledger search"
                  >
                    <Symbol name="close" size={13} />
                  </button>
                )}
              </div>

              <select
                aria-label="Filter by payment method"
                className={styles.filterSelect}
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value as 'all' | 'cash' | 'transfer' | 'pos')}
              >
                <option value="all">All Methods</option>
                <option value="cash">Cash Only</option>
                <option value="transfer">Bank Transfer</option>
                {ledgerTab === 'inflows' && <option value="pos">POS Terminal</option>}
              </select>
            </div>
          </div>

          {/* Category Filter Strip (Expenses tab only) */}
          {ledgerTab === 'expenses' && (
            <div className={styles.categoryStrip}>
              <button
                type="button"
                className={`${styles.catPill} ${categoryFilter === 'all' ? styles.catPillActive : ''}`}
                onClick={() => setCategoryFilter('all')}
              >
                All Categories
              </button>
              {EXPENSE_CATEGORIES.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  className={`${styles.catPill} ${categoryFilter === cat.key ? styles.catPillActive : ''}`}
                  onClick={() => setCategoryFilter(cat.key)}
                >
                  <Symbol name={cat.icon} size={13} />
                  <span>{cat.shortLabel}</span>
                </button>
              ))}
            </div>
          )}

          {/* Ledger Table */}
          {ledgerTab === 'expenses' ? (
            filteredExpenses.length === 0 ? (
              <div className={styles.emptyCard}>
                <EmptyState
                  icon={<Symbol name="receipt_long" size={34} />}
                  title={
                    search || categoryFilter !== 'all' || methodFilter !== 'all'
                      ? 'No matching expenses'
                      : `No expenses logged for ${displayDateText}`
                  }
                  description={
                    search || categoryFilter !== 'all' || methodFilter !== 'all'
                      ? 'Try clearing your filters to view all expenses for this date.'
                      : 'Log fuel, threads, tailor wages, or delivery fares using the quick presets on the right.'
                  }
                  action={
                    search || categoryFilter !== 'all' || methodFilter !== 'all'
                      ? {
                          label: 'Reset Filters',
                          onClick: () => {
                            setSearch('');
                            setCategoryFilter('all');
                            setMethodFilter('all');
                          },
                        }
                      : { label: 'Log First Expense', onClick: () => onOpenCreateExpense() }
                  }
                />
              </div>
            ) : (
              <div className={styles.tableCard} role="table" aria-label="Daily expenses ledger">
                <div className={styles.tableHeader}>
                  <span>Expense &amp; Category</span>
                  <span>Method</span>
                  <span className={styles.alignRight}>Amount</span>
                  <span className={styles.alignRight}>Actions</span>
                </div>
                <div className={styles.tableBody}>
                  {filteredExpenses.map((exp) => {
                    const cat = EXPENSE_CATEGORIES.find((c) => c.key === exp.category);
                    const linkedOrder = exp.orderId ? orderMap.get(exp.orderId) : undefined;
                    return (
                      <div key={exp.id} className={styles.tableRow}>
                        <div className={styles.descCell}>
                          <span className={styles.catIconBox}>
                            <Symbol name={cat?.icon || 'payments'} size={15} />
                          </span>
                          <div className={styles.descText}>
                            <span className={styles.rowTitle}>
                              {exp.description || cat?.shortLabel || 'Workshop Expense'}
                            </span>
                            <div className={styles.rowSub}>
                              <span>{cat?.shortLabel || exp.category}</span>
                              {linkedOrder && (
                                <>
                                  <span>·</span>
                                  <Link
                                    href={ROUTES.productionOrder(linkedOrder)}
                                    className={styles.orderLink}
                                  >
                                    {linkedOrder.customerName} ({linkedOrder.styleName || 'Order'})
                                  </Link>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div>
                          <span className={styles.methodPill}>{getMethodLabel(exp.method)}</span>
                        </div>

                        <div className={styles.alignRight}>
                          <strong className={styles.amountNeg}>
                            -{currencySymbol}{formatNumber(exp.amount)}
                          </strong>
                        </div>

                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            onClick={() => onEditExpense(exp)}
                            aria-label={`Edit ${exp.description || 'expense'}`}
                            title="Edit expense"
                          >
                            <Symbol name="edit" size={14} />
                          </button>
                          <button
                            type="button"
                            className={`${styles.iconActionBtn} ${styles.deleteActionBtn}`}
                            onClick={() => onDeleteExpense(exp.id)}
                            aria-label={`Delete ${exp.description || 'expense'}`}
                            title="Delete expense"
                          >
                            <Symbol name="delete" size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )
          ) : filteredPayments.length === 0 ? (
            <div className={styles.emptyCard}>
              <EmptyState
                icon={<Symbol name="payments" size={34} />}
                title={`No payment inflows recorded for ${displayDateText}`}
                description="Order deposits, balance settlements, and POS sales recorded on this date appear here automatically."
              />
            </div>
          ) : (
            <div className={styles.tableCard} role="table" aria-label="Daily payment inflows">
              <div className={styles.inflowHeader}>
                <span>Client &amp; Order</span>
                <span>Channel</span>
                <span>Method</span>
                <span className={styles.alignRight}>Amount</span>
              </div>
              <div className={styles.tableBody}>
                {filteredPayments.map((pay) => (
                  <div key={pay.id} className={styles.inflowRow}>
                    <div className={styles.descCell}>
                      <span className={styles.inflowIconBox}>
                        <Symbol name="payments" size={15} />
                      </span>
                      <div className={styles.descText}>
                        <span className={styles.rowTitle}>
                          {pay.customerName || 'Walk-in Client'}
                        </span>
                        <span className={styles.rowSub}>
                          {pay.orderDetails || pay.referenceNote || 'Order payment'}
                        </span>
                      </div>
                    </div>

                    <div>
                      <span className={styles.channelPill}>
                        {pay.channel === 'pos_counter' ? 'POS Counter' : 'Bespoke'}
                      </span>
                    </div>

                    <div>
                      <span className={styles.methodPill}>{getMethodLabel(pay.method)}</span>
                    </div>

                    <div className={styles.alignRight}>
                      <strong className={styles.amountPos}>
                        +{currencySymbol}{formatNumber(pay.amount)}
                      </strong>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Right Closing & Quick-Log Rail */}
        <aside className={styles.closingRail} aria-label="End-of-Day Closing Rail">
          {/* Card 1: Cash Drawer Reconciliation */}
          <div className={styles.railCard}>
            <div className={styles.railCardHeader}>
              <div className={styles.railTitleWrap}>
                <Symbol name="account_balance_wallet" size={16} />
                <h2 className={styles.railTitle}>Cash Drawer Closing</h2>
              </div>
              <span className={`${styles.statusPill} ${styles[`tone_${statusBadge.tone}`]}`}>
                {statusBadge.label}
              </span>
            </div>

            <div className={styles.drawerLedger}>
              <div className={styles.drawerRow}>
                <span>Cash Collected</span>
                <span className={styles.valPositive}>+{currencySymbol}{formatNumber(drawerCashInflow)}</span>
              </div>
              <div className={styles.drawerRow}>
                <span>Petty Cash Paid Out</span>
                <span className={styles.valNegative}>-{currencySymbol}{formatNumber(drawerCashOutflow)}</span>
              </div>
              <div className={styles.drawerDivider} />
              <div className={styles.drawerTotalRow}>
                <span>Expected in Drawer</span>
                <strong>
                  {expectedDrawerCash < 0 ? '-' : ''}{currencySymbol}{formatNumber(Math.abs(expectedDrawerCash))}
                </strong>
              </div>
            </div>

            <div className={styles.countField}>
              <label htmlFor="desktop-physical-cash" className={styles.countLabel}>
                Physical Cash Counted
              </label>
              <div className={styles.countInputWrap}>
                <span className={styles.countPrefix}>{currencySymbol}</span>
                <input
                  id="desktop-physical-cash"
                  type="text"
                  inputMode="decimal"
                  className={styles.countInput}
                  placeholder="Enter cash counted in drawer…"
                  value={physicalCount}
                  onChange={(e) => onPhysicalCountChange(e.target.value)}
                />
              </div>
            </div>

            {reconcileStatus !== 'awaiting' && (
              <div className={`${styles.verdictBanner} ${styles[`banner_${reconcileStatus}`]}`}>
                <Symbol
                  name={reconcileStatus === 'balanced' ? 'check_circle' : 'warning'}
                  size={16}
                />
                <span>
                  {reconcileStatus === 'balanced'
                    ? 'Drawer matches expected cash to the exact unit.'
                    : reconcileStatus === 'surplus'
                      ? `Drawer has a surplus of +${currencySymbol}${formatNumber(drawerDiff)}.`
                      : `Drawer is short by -${currencySymbol}${formatNumber(Math.abs(drawerDiff))}.`}
                </span>
              </div>
            )}

            <button
              type="button"
              className={styles.copyReportBtn}
              onClick={onShareSummary}
            >
              <Symbol name="content_copy" size={15} />
              <span>Copy Closing Summary</span>
            </button>
          </div>

          {/* Card 2: Quick Expense Presets */}
          <div className={styles.railCard}>
            <div className={styles.railCardHeader}>
              <h3 className={styles.railSubTitle}>Quick Log Workshop Expense</h3>
            </div>
            <div className={styles.presetGrid}>
              {workshopPresets.map((preset) => {
                const cat = EXPENSE_CATEGORIES.find((c) => c.key === preset.category);
                return (
                  <button
                    key={preset.label}
                    type="button"
                    className={styles.presetCardBtn}
                    onClick={() => onOpenCreateExpense(preset)}
                  >
                    <span className={styles.presetIcon}>
                      <Symbol name={cat?.icon || 'payments'} size={15} />
                    </span>
                    <span className={styles.presetLabel}>{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
