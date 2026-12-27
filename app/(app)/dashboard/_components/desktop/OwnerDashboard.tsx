'use client';

import { useState, useMemo } from 'react';
import Image from 'next/image';
import { useData } from '@/contexts/DataContext';
import type { Order, OrderStatus } from '@/lib/types';
import { CRAFT_ROLE_LABELS, getBalanceOwed, isOverdue } from '@/lib/types';
import { formatCurrency, getCurrencySymbol, getShopCurrency } from '@/lib/formatters';
import { useOwnerDashboardData } from '../../_hooks/useOwnerDashboardData';
import { useOpenLoops } from '../../_hooks/useOpenLoops';
import { useShowroomStockMetrics } from '../../_hooks/useShowroomStockMetrics';
import TodayPrioritiesWidget from '../TodayPrioritiesWidget';
import ProfileSetupProgress from '../ProfileSetupProgress';
import AtelierFirstWinCard from '../AtelierFirstWinCard';
import pageStyles from '../../page.module.css';
import styles from './OwnerDashboard.module.css';
import Symbol from '@/components/ui/Symbol/Symbol';
import EarningsContextHint from '../EarningsContextHint';
import { ROUTES } from '@/lib/routes';

// ============================================================
// Owner Dashboard — Desktop Executive Workspace
// (Strictly desktop-only; mobile/OwnerDashboard.tsx is untouched)
// ============================================================

const ACTIVE_STAGES: Array<{
  key: 'All' | 'Documented' | 'Cutting' | 'Sewing' | 'Ready';
  label: string;
  colorClass?: string;
}> = [
    { key: 'All', label: 'All' },
    { key: 'Documented', label: 'Documented', colorClass: 'stageDocumented' },
    { key: 'Cutting', label: 'Cutting', colorClass: 'stageCutting' },
    { key: 'Sewing', label: 'Sewing', colorClass: 'stageSewing' },
    { key: 'Ready', label: 'Ready', colorClass: 'stageReady' },
  ];

function formatShortDueDate(dueDate?: string): { label: string; tone: 'overdue' | 'today' | 'normal' } {
  if (!dueDate) return { label: 'No date', tone: 'normal' };
  const d = new Date(dueDate);
  if (Number.isNaN(d.getTime())) return { label: 'No date', tone: 'normal' };
  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const dueStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  if (dueStart < todayStart) {
    const days = Math.round((todayStart - dueStart) / (24 * 60 * 60 * 1000));
    return { label: `${days}d overdue`, tone: 'overdue' };
  }
  if (dueStart === todayStart) {
    return { label: 'Due today', tone: 'today' };
  }
  return {
    label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    tone: 'normal',
  };
}

export default function OwnerDashboard({
  orders,
  staffMembers,
  onNavigate,
}: {
  orders: Order[];
  staffMembers: ReturnType<typeof useData>['staffMembers'];
  onNavigate: (href: string) => void;
}) {
  const { currentShop, customers, exceptions } = useData();
  const businessMode = currentShop?.businessMode || 'bespoke';
  const isRtw = businessMode === 'rtw';
  const isHybrid = businessMode === 'hybrid';
  const [hybridLens, setHybridLens] = useState<'bespoke' | 'rtw'>('bespoke');
  const [stageFilter, setStageFilter] = useState<'All' | 'Documented' | 'Cutting' | 'Sewing' | 'Ready'>('All');

  const showroomMetrics = useShowroomStockMetrics(currentShop?.id, isRtw || isHybrid);

  const {
    hideCollected,
    hideProjected,
    toggleHideCollected,
    collected,
    collectedFromThisMonthOrders,
    collectedFromEarlierOrders,
    lastMonthCollected,
    lifetimeCollected,
    currentMonthLabel,
    lastMonthLabel,
    monthlyRevenue,
    urgentCount,
    dueTodayCount,
    uncutFabricsCount,
    debtTotal,
    debtorsCount,
    teamSnapshot,
  } = useOwnerDashboardData(orders, staffMembers);

  const currencySymbol = getCurrencySymbol(getShopCurrency(currentShop));
  const openLoops = useOpenLoops(
    orders,
    customers,
    exceptions,
    businessMode,
    { lowStockCount: showroomMetrics.lowStockCount, outOfStockCount: showroomMetrics.outOfStockCount },
    currencySymbol,
    currentShop?.name
  );

  const isDayOne = isRtw
    ? orders.length === 0 && showroomMetrics.totalPieces === 0
    : isHybrid
      ? orders.length === 0 && showroomMetrics.totalPieces === 0
      : orders.length === 0;

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  const todayRegisterSales = useMemo(() => {
    return orders.filter((o) => {
      const orderDate = o.createdAt ? new Date(o.createdAt).toISOString().split('T')[0] : '';
      return orderDate === todayStr;
    });
  }, [orders, todayStr]);

  const recentRegisterSales = useMemo(() => {
    if (todayRegisterSales.length > 0) return todayRegisterSales.slice(0, 6);
    return orders.slice(0, 6);
  }, [orders, todayRegisterSales]);

  // Live stage counts for the Production Pipeline strip
  const stageCounts = useMemo(() => {
    const counts: Record<OrderStatus, number> = {
      Documented: 0,
      Cutting: 0,
      Sewing: 0,
      Ready: 0,
      Delivered: 0,
    };
    for (const o of orders) {
      if (counts[o.status] !== undefined) {
        counts[o.status] += 1;
      }
    }
    return counts;
  }, [orders]);

  const activeOrdersCount = useMemo(
    () => orders.filter((o) => o.status !== 'Delivered').length,
    [orders]
  );

  const staffNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of staffMembers || []) {
      if (member.uid && member.name) {
        map.set(member.uid, member.name);
      }
    }
    return map;
  }, [staffMembers]);

  const sortedTeamSnapshot = useMemo(() => {
    return [...teamSnapshot].sort((a, b) => {
      if (b.overdue !== a.overdue) return b.overdue - a.overdue;
      return b.active - a.active;
    });
  }, [teamSnapshot]);

  const visibleTeamSnapshot = sortedTeamSnapshot.slice(0, 8);
  const hiddenTeamCount = Math.max(0, sortedTeamSnapshot.length - visibleTeamSnapshot.length);

  const unassignedActiveCount = useMemo(
    () => orders.filter((o) => o.status !== 'Delivered' && !o.assignedTo).length,
    [orders]
  );

  // Top 6 active orders (filterable by stage right inside the Active Orders card)
  const filteredActiveOrders = useMemo(() => {
    return orders
      .filter((o) => {
        if (o.status === 'Delivered') return false;
        if (stageFilter !== 'All' && o.status !== stageFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const aOverdue = isOverdue(a) ? 0 : 1;
        const bOverdue = isOverdue(b) ? 0 : 1;
        if (aOverdue !== bOverdue) return aOverdue - bOverdue;
        const aUrgent = a.priority === 'rush' || a.priority === 'urgent' ? 0 : 1;
        const bUrgent = b.priority === 'rush' || b.priority === 'urgent' ? 0 : 1;
        if (aUrgent !== bUrgent) return aUrgent - bUrgent;
        const aDue = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
        const bDue = b.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
        return aDue - bDue;
      })
      .slice(0, 6);
  }, [orders, stageFilter]);

  const showRtwView = isRtw || (isHybrid && hybridLens === 'rtw');
  const goalPct = currentShop?.monthlyRevenueTarget
    ? Math.min(100, Math.round((monthlyRevenue / currentShop.monthlyRevenueTarget) * 100))
    : 0;

  return (
    <div className={styles.content}>
      {/* ── Row 1: Top Bento — Signature Dark Indigo Hero (7fr) + 2x2 KPI Grid (5fr) ── */}
      <div className={styles.topBento}>
        <section className={styles.hero} aria-label="Workshop financial summary">
          <div className={styles.heroStitchBorder} aria-hidden="true" />
          <div className={styles.heroWatermark} aria-hidden="true">
            {isRtw ? (
              <svg width="210" height="210" viewBox="0 0 180 180" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="90" cy="90" r="82" stroke="white" strokeWidth="1" strokeDasharray="3 3" opacity="0.4" />
                <circle cx="90" cy="90" r="70" stroke="white" strokeWidth="0.7" opacity="0.3" />
                <circle cx="90" cy="90" r="54" stroke="white" strokeWidth="1" strokeDasharray="6 4" opacity="0.35" />
                <path d="M90 46 C83 46 78 51 78 58 C78 65 88 67 90 75 L90 82" stroke="white" strokeWidth="2.5" strokeLinecap="round" opacity="0.7" />
                <path d="M90 82 L38 122 C35 124 37 128 41 128 L139 128 C143 128 145 124 142 122 Z" stroke="white" strokeWidth="2.5" strokeLinejoin="round" opacity="0.65" />
                <circle cx="90" cy="105" r="3.5" fill="white" opacity="0.8" />
              </svg>
            ) : (
              <svg width="210" height="210" viewBox="0 0 180 180" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="90" cy="90" r="82" stroke="white" strokeWidth="1" strokeDasharray="3 3" opacity="0.4" />
                <circle cx="90" cy="90" r="70" stroke="white" strokeWidth="0.7" opacity="0.3" />
                <circle cx="90" cy="90" r="54" stroke="white" strokeWidth="1" strokeDasharray="6 4" opacity="0.35" />
                <path d="M50 130L130 50" stroke="white" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
                <path d="M130 130L50 50" stroke="white" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
                <circle cx="48" cy="132" r="14" stroke="white" strokeWidth="2" opacity="0.5" />
                <circle cx="132" cy="132" r="14" stroke="white" strokeWidth="2" opacity="0.5" />
                <circle cx="90" cy="90" r="4.5" fill="white" opacity="0.8" />
              </svg>
            )}
          </div>

          <div className={styles.heroHeaderRow}>
            <div className={styles.heroIdentity}>
              <span className={styles.heroShopName}>{currentShop?.name || 'My Workshop'}</span>
              <span className={styles.heroModeTag}>
                {isRtw ? 'Showroom' : isHybrid ? 'Hybrid Workshop' : 'Bespoke Workshop'}
              </span>
            </div>

            {isHybrid && (
              <div className={styles.hybridToggle} role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={hybridLens === 'bespoke'}
                  className={`${styles.hybridToggleBtn} ${hybridLens === 'bespoke' ? styles.hybridToggleBtnActive : ''}`}
                  onClick={() => setHybridLens('bespoke')}
                >
                  Bespoke
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={hybridLens === 'rtw'}
                  className={`${styles.hybridToggleBtn} ${hybridLens === 'rtw' ? styles.hybridToggleBtnActive : ''}`}
                  onClick={() => setHybridLens('rtw')}
                >
                  Showroom
                </button>
              </div>
            )}
          </div>

          <div className={styles.heroMetricBlock}>
            <div className={styles.heroPrimaryLabelRow}>
              <span className={styles.heroPrimaryLabel}>Collected This Month</span>
              <button
                type="button"
                onClick={toggleHideCollected}
                className={styles.heroPrivacyBtn}
                title={hideCollected ? 'Show Balance' : 'Hide Balance'}
                aria-label={hideCollected ? 'Show Balance' : 'Hide Balance'}
              >
                <Symbol name={hideCollected ? 'visibility_off' : 'visibility'} size={14} />
              </button>
            </div>
            <button
              type="button"
              className={styles.heroPrimaryValueBtn}
              onClick={() => onNavigate(ROUTES.reports)}
              title="Open Financial Reports"
            >
              {hideCollected ? '******' : formatCurrency(collected, currentShop?.currency)}
            </button>
            <EarningsContextHint
              collected={collected}
              collectedFromThisMonthOrders={collectedFromThisMonthOrders}
              collectedFromEarlierOrders={collectedFromEarlierOrders}
              lastMonthCollected={lastMonthCollected}
              lifetimeCollected={lifetimeCollected}
              currentMonthLabel={currentMonthLabel}
              lastMonthLabel={lastMonthLabel}
              currency={currentShop?.currency}
              hideFigures={hideCollected}
              onOpenReports={() => onNavigate(ROUTES.reports)}
            />
          </div>

          <div className={styles.heroFooter}>
            {currentShop?.monthlyRevenueTarget ? (
              <div className={styles.goalBlock}>
                <div className={styles.goalMetaRow}>
                  <span className={styles.goalLabel}>Monthly Revenue Target · {goalPct}%</span>
                  <span className={styles.goalNums}>
                    {hideCollected ? '******' : formatCurrency(monthlyRevenue, currentShop?.currency)} /{' '}
                    {hideCollected ? '******' : formatCurrency(currentShop.monthlyRevenueTarget, currentShop?.currency)}
                  </span>
                </div>
                <div className={styles.goalTrack}>
                  <div
                    className={styles.goalFill}
                    style={{ width: `${goalPct}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className={styles.goalPromptRow}>
                <div>
                  <span className={styles.goalPromptTitle}>Monthly Sales Target</span>
                  <span className={styles.goalPromptSub}>Track your monthly revenue goal right here.</span>
                </div>
                <button
                  type="button"
                  className={styles.heroPillBtn}
                  onClick={() => onNavigate(ROUTES.settingsStudio)}
                >
                  Set Goal
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Right 2x2 Crisp Executive KPI Cards */}
        <div className={styles.kpiGrid}>
          {showRtwView ? (
            <>
              <button type="button" className={styles.kpiCard} onClick={() => onNavigate(ROUTES.stock)}>
                <div className={styles.kpiHeader}>
                  <span className={styles.kpiLabel}>On Rack Stock</span>
                  <span className={styles.kpiIconWrap}><Symbol name="storefront" size={16} /></span>
                </div>
                <span className={styles.kpiValue}>{showroomMetrics.totalPieces} pcs</span>
                <span className={styles.kpiSub}>Available showroom pieces</span>
              </button>

              <button type="button" className={styles.kpiCard} onClick={() => onNavigate(ROUTES.stock)}>
                <div className={styles.kpiHeader}>
                  <span className={styles.kpiLabel}>Low Stock</span>
                  <span className={`${styles.kpiIconWrap} ${showroomMetrics.lowStockCount > 0 ? styles.kpiIconDanger : ''}`}>
                    <Symbol name="warning" size={16} />
                  </span>
                </div>
                <span className={`${styles.kpiValue} ${showroomMetrics.lowStockCount > 0 ? styles.kpiValueDanger : ''}`}>
                  {showroomMetrics.lowStockCount}
                </span>
                <span className={styles.kpiSub}>Items needing restock</span>
              </button>

              <button type="button" className={styles.kpiCard} onClick={() => onNavigate(ROUTES.collections)}>
                <div className={styles.kpiHeader}>
                  <span className={styles.kpiLabel}>Balances Owed</span>
                  <span className={styles.kpiIconWrap}><Symbol name="account_balance_wallet" size={16} /></span>
                </div>
                <span className={`${styles.kpiValue} ${debtorsCount > 0 ? styles.kpiValueAccent : ''}`}>
                  {hideCollected || hideProjected ? '******' : formatCurrency(debtTotal, currentShop?.currency)}
                </span>
                <span className={styles.kpiSub}>
                  {debtorsCount === 0 ? 'All accounts settled' : `${debtorsCount} client${debtorsCount === 1 ? '' : 's'} with balance`}
                </span>
              </button>

              <button type="button" className={styles.kpiCard} onClick={() => onNavigate(ROUTES.stock)}>
                <div className={styles.kpiHeader}>
                  <span className={styles.kpiLabel}>Today&apos;s Sales</span>
                  <span className={styles.kpiIconWrap}><Symbol name="point_of_sale" size={16} /></span>
                </div>
                <span className={styles.kpiValue}>{todayRegisterSales.length}</span>
                <span className={styles.kpiSub}>Open Counter POS</span>
              </button>
            </>
          ) : (
            <>
              <button type="button" className={styles.kpiCard} onClick={() => onNavigate(ROUTES.collections)}>
                <div className={styles.kpiHeader}>
                  <span className={styles.kpiLabel}>Balances Owed</span>
                  <span className={styles.kpiIconWrap}><Symbol name="account_balance_wallet" size={16} /></span>
                </div>
                <span className={`${styles.kpiValue} ${debtorsCount > 0 ? styles.kpiValueAccent : ''}`}>
                  {hideCollected || hideProjected ? '******' : formatCurrency(debtTotal, currentShop?.currency)}
                </span>
                <span className={styles.kpiSub}>
                  {debtorsCount === 0 ? 'All clients paid up' : `${debtorsCount} unpaid balance${debtorsCount === 1 ? '' : 's'}`}
                </span>
              </button>

              <button type="button" className={styles.kpiCard} onClick={() => onNavigate(ROUTES.fabrics)}>
                <div className={styles.kpiHeader}>
                  <span className={styles.kpiLabel}>Uncut Fabrics</span>
                  <span className={`${styles.kpiIconWrap} ${uncutFabricsCount > 0 ? styles.kpiIconDanger : ''}`}>
                    <Symbol name="texture" size={16} />
                  </span>
                </div>
                <span className={`${styles.kpiValue} ${uncutFabricsCount > 0 ? styles.kpiValueDanger : ''}`}>
                  {uncutFabricsCount}
                </span>
                <span className={styles.kpiSub}>
                  {uncutFabricsCount === 0 ? 'Cutting table clear' : 'Waiting at cutting table'}
                </span>
              </button>

              <button type="button" className={styles.kpiCard} onClick={() => onNavigate(ROUTES.production)}>
                <div className={styles.kpiHeader}>
                  <span className={styles.kpiLabel}>Overdue &amp; Rush</span>
                  <span className={`${styles.kpiIconWrap} ${urgentCount > 0 ? styles.kpiIconDanger : ''}`}>
                    <Symbol name="warning" size={16} />
                  </span>
                </div>
                <span className={`${styles.kpiValue} ${urgentCount > 0 ? styles.kpiValueDanger : ''}`}>
                  {urgentCount}
                </span>
                <span className={styles.kpiSub}>
                  {urgentCount === 0 ? 'Everything on schedule' : 'Needs immediate attention'}
                </span>
              </button>

              <button type="button" className={styles.kpiCard} onClick={() => onNavigate(ROUTES.calendar)}>
                <div className={styles.kpiHeader}>
                  <span className={styles.kpiLabel}>Due Today</span>
                  <span className={styles.kpiIconWrap}><Symbol name="calendar_today" size={16} /></span>
                </div>
                <span className={`${styles.kpiValue} ${dueTodayCount > 0 ? styles.kpiValueAccent : ''}`}>
                  {dueTodayCount}
                </span>
                <span className={styles.kpiSub}>
                  {dueTodayCount === 0 ? 'No deliveries due today' : 'Scheduled for handover'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Day 1 Launchpad & Setup Progress */}
      {isDayOne && (
        <AtelierFirstWinCard
          shopName={currentShop?.name || 'Your Workshop'}
          onNavigate={onNavigate}
          businessMode={businessMode}
          shopSlug={currentShop?.slug || currentShop?.id}
        />
      )}

      <ProfileSetupProgress
        onNavigate={onNavigate}
        businessMode={businessMode}
        stockCount={showroomMetrics.totalPieces}
      />

      {/* ── Band 2: Operations Workspace (7fr Active Orders + Pipeline / 5fr Priorities & Team) ── */}
      {(isRtw ? showroomMetrics.totalPieces > 0 || orders.length > 0 : orders.length > 0) && (
        <div className={styles.workspaceGrid}>
          <div className={styles.mainCol}>
            {showRtwView ? (
              <section className={styles.panelCard} aria-label="Today's counter sales">
                <div className={styles.sectionHeader}>
                  <div className={styles.sectionTitleGroup}>
                    <Symbol name="point_of_sale" size={17} className={styles.sectionIcon} />
                    <h2 className={styles.sectionTitle}>Today&apos;s Counter Sales</h2>
                    {todayRegisterSales.length > 0 && (
                      <span className={styles.sectionCountBadge}>
                        {todayRegisterSales.length} {todayRegisterSales.length === 1 ? 'sale' : 'sales'}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className={styles.sectionActionLink}
                    onClick={() => onNavigate(ROUTES.stock)}
                  >
                    <span>Open POS</span>
                    <Symbol name="chevron_right" size={14} />
                  </button>
                </div>

                {recentRegisterSales.length > 0 ? (
                  <div className={styles.ordersTable}>
                    {recentRegisterSales.map((sale) => {
                      const timeLabel = sale.createdAt
                        ? new Date(sale.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : '';
                      const cleanDetails = (sale.orderDetails || '')
                        .replace(/^POS Sale:\s*/i, '')
                        .slice(0, 56);
                      const rawMethod = (sale.payments?.[0] as { method?: string } | undefined)?.method;
                      const paymentMethod = rawMethod
                        ? (rawMethod === 'pos' ? 'Card' : rawMethod.toUpperCase())
                        : 'PAID';

                      return (
                        <button
                          key={sale.id}
                          type="button"
                          className={styles.orderRow}
                          onClick={() => onNavigate(ROUTES.receipt(sale.id))}
                        >
                          <div className={styles.orderClientCol}>
                            <span className={styles.orderClientName}>{sale.customerName || 'Retail Walk-In'}</span>
                            <span className={styles.orderSubMeta}>
                              {timeLabel ? `${timeLabel} · ` : ''}{cleanDetails || 'Counter purchase'}
                            </span>
                          </div>
                          <span className={styles.stagePill}>{paymentMethod}</span>
                          <span className={styles.orderBalancePaid}>
                            {formatCurrency(sale.totalBill, currentShop?.currency)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className={styles.emptyTableState}>
                    <Symbol name="receipt_long" size={24} />
                    <p>No counter sales recorded yet today.</p>
                    <button
                      type="button"
                      className={styles.inlinePrimaryBtn}
                      onClick={() => onNavigate(ROUTES.stock)}
                    >
                      Open Counter POS
                    </button>
                  </div>
                )}
              </section>
            ) : (
              <section className={styles.panelCard} aria-label="Active workshop orders">
                <div className={styles.sectionHeader}>
                  <div className={styles.sectionTitleGroup}>
                    <Symbol name="precision_manufacturing" size={17} className={styles.sectionIcon} />
                    <h2 className={styles.sectionTitle}>Active Orders</h2>
                    <span className={styles.sectionCountBadge}>
                      {activeOrdersCount} in progress
                    </span>
                  </div>
                  <button
                    type="button"
                    className={styles.sectionActionLink}
                    onClick={() => onNavigate(ROUTES.production)}
                  >
                    <span>Open Board</span>
                    <Symbol name="chevron_right" size={14} />
                  </button>
                </div>

                {/* Compact Inline Pipeline Filter Pills + Thin Distribution Bar */}
                <div className={styles.inlinePipelineWrap}>
                  <div className={styles.filterPillsRow} role="tablist" aria-label="Filter active orders by stage">
                    {ACTIVE_STAGES.map((stage) => {
                      const count =
                        stage.key === 'All'
                          ? activeOrdersCount
                          : stageCounts[stage.key];
                      const isActive = stageFilter === stage.key;
                      return (
                        <button
                          key={stage.key}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          className={`${styles.filterPill} ${isActive ? styles.filterPillActive : ''}`}
                          onClick={() => setStageFilter(stage.key)}
                        >
                          {stage.colorClass && (
                            <span className={`${styles.stageDot} ${styles[stage.colorClass]}`} />
                          )}
                          <span>{stage.label}</span>
                          <span className={styles.filterPillCount}>{count}</span>
                        </button>
                      );
                    })}
                  </div>

                  {activeOrdersCount > 0 && (
                    <div className={styles.pipelineBar} aria-hidden="true">
                      {(['Documented', 'Cutting', 'Sewing', 'Ready'] as const).map((key) => {
                        const count = stageCounts[key];
                        if (count === 0) return null;
                        return (
                          <div
                            key={key}
                            className={`${styles.pipelineSegment} ${styles[`stage${key}`]}`}
                            style={{ width: `${(count / activeOrdersCount) * 100}%` }}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>

                {filteredActiveOrders.length > 0 ? (
                  <div className={styles.ordersTable}>
                    <div className={styles.ordersTableHead} aria-hidden="true">
                      <span>Client &amp; Garment</span>
                      <span>Stage</span>
                      <span>Due Date</span>
                      <span style={{ textAlign: 'right' }}>Balance</span>
                    </div>
                    {filteredActiveOrders.map((order) => {
                      const due = formatShortDueDate(order.dueDate);
                      const balance = getBalanceOwed(order);
                      const isRush = order.priority === 'rush' || order.priority === 'urgent';
                      const assignedTailor = order.assignedTo ? staffNameById.get(order.assignedTo) : undefined;
                      return (
                        <button
                          key={order.id}
                          type="button"
                          className={styles.orderRow}
                          onClick={() => onNavigate(ROUTES.productionOrder(order))}
                        >
                          <div className={styles.orderClientCol}>
                            <div className={styles.orderNameLine}>
                              <span className={styles.orderClientName}>{order.customerName || 'Walk-in Client'}</span>
                              {isRush && <span className={styles.rushTag}>Rush</span>}
                            </div>
                            <span className={styles.orderSubMeta}>
                              {order.styleName || 'Bespoke Garment'}
                              {assignedTailor ? ` · ${assignedTailor}` : ''}
                              {order.orderDetails ? ` · ${order.orderDetails.slice(0, 32)}` : ''}
                            </span>
                          </div>

                          <span className={`${styles.stagePill} ${styles[`pill${order.status}`] || ''}`}>
                            {order.status}
                          </span>

                          <span
                            className={`${styles.dueText} ${due.tone === 'overdue'
                                ? styles.dueOverdue
                                : due.tone === 'today'
                                  ? styles.dueToday
                                  : ''
                              }`}
                          >
                            {due.label}
                          </span>

                          <span className={balance > 0 ? styles.orderBalanceOwed : styles.orderBalancePaid}>
                            {balance > 0
                              ? (hideCollected || hideProjected ? '******' : formatCurrency(balance, currentShop?.currency))
                              : 'Paid'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className={styles.emptyTableState}>
                    <Symbol name="check_circle" size={22} />
                    <p>
                      {stageFilter === 'All'
                        ? 'All orders are delivered! Start a new garment order whenever you are ready.'
                        : `No orders currently in ${stageFilter}.`}
                    </p>
                    {stageFilter !== 'All' ? (
                      <button
                        type="button"
                        className={styles.inlineGhostBtn}
                        onClick={() => setStageFilter('All')}
                      >
                        Show all active orders
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={styles.inlinePrimaryBtn}
                        onClick={() => onNavigate(ROUTES.orderNew)}
                      >
                        <Symbol name="add" size={16} />
                        <span>New Order</span>
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}
          </div>

          <div className={styles.railCol}>
            {/* Today's Schedule & Priorities */}
            <TodayPrioritiesWidget loops={openLoops} onNavigate={onNavigate} />
          </div>
        </div>
      )}

      {/* ── Band 3: Full-Width Team Workload Grid (or Solo Invite Strip) ── */}
      {(isRtw ? showroomMetrics.totalPieces > 0 || orders.length > 0 : orders.length > 0) &&
        (teamSnapshot.length === 0 ? (
          <div className={pageStyles.teamInviteCard}>
            <div className={pageStyles.teamInviteLeft}>
              <div className={pageStyles.teamInviteIconWrap}>
                <Symbol name={isRtw ? 'storefront' : 'group_add'} size={18} />
              </div>
              <div>
                <span className={pageStyles.teamInviteTitle}>
                  {isRtw ? 'Add Sales & Store Staff' : 'Invite Your Workshop Team'}
                </span>
                <span className={pageStyles.teamInviteSub}>
                  {isRtw
                    ? 'Invite cashiers and attendants to manage counter sales'
                    : 'Assign garments by specialty & track completed pieces'}
                </span>
              </div>
            </div>
            <button
              type="button"
              className={pageStyles.teamInviteBtn}
              onClick={() => onNavigate(ROUTES.settingsStaff)}
            >
              Add Team
            </button>
          </div>
        ) : (
          <section className={styles.panelCard} aria-label="Team workload">
            <div className={styles.sectionHeader}>
              <div className={styles.sectionTitleGroup}>
                <Symbol name="group" size={17} className={styles.sectionIcon} />
                <h2 className={styles.sectionTitle}>{isRtw ? 'Store Staff' : 'Team Workload'}</h2>
                <span className={styles.sectionCountBadge}>{teamSnapshot.length}</span>
                {!showRtwView && unassignedActiveCount > 0 && (
                  <button
                    type="button"
                    className={styles.unassignedCueBtn}
                    onClick={() => onNavigate(ROUTES.production)}
                  >
                    <Symbol name="warning" size={13} />
                    <span>
                      {unassignedActiveCount} unassigned {unassignedActiveCount === 1 ? 'order' : 'orders'}
                    </span>
                  </button>
                )}
              </div>
              <button
                type="button"
                className={styles.sectionActionLink}
                onClick={() => onNavigate(ROUTES.settingsStaff)}
              >
                <span>Manage Team</span>
                <Symbol name="chevron_right" size={14} />
              </button>
            </div>

            <div className={styles.teamCardGrid}>
              {visibleTeamSnapshot.map(({ staff, active, overdue, completed }) => (
                <button
                  key={staff.uid}
                  type="button"
                  className={styles.teamRow}
                  onClick={() => onNavigate(isRtw ? ROUTES.settingsStaff : `/production?staff=${staff.uid}`)}
                >
                  <div className={styles.teamRowLeft}>
                    {staff.avatarUrl ? (
                      <Image
                        src={staff.avatarUrl}
                        alt=""
                        width={34}
                        height={34}
                        className={styles.teamAvatarImg}
                      />
                    ) : (
                      <div className={styles.teamAvatarFallback}>{staff.name?.[0] || 'S'}</div>
                    )}
                    <div className={styles.teamMeta}>
                      <span className={styles.teamName}>{staff.name}</span>
                      <span className={styles.teamSub}>
                        {CRAFT_ROLE_LABELS[staff.craftRole || 'tailor']} · {completed} done
                      </span>
                    </div>
                  </div>
                  <div className={styles.teamRowRight}>
                    {active === 0 ? (
                      <span className={styles.teamAvailablePill}>Available</span>
                    ) : (
                      <span className={styles.teamActivePill}>{active} active</span>
                    )}
                    {overdue > 0 && <span className={styles.teamOverduePill}>{overdue} late</span>}
                  </div>
                </button>
              ))}
            </div>

            {hiddenTeamCount > 0 && (
              <button
                type="button"
                className={styles.sectionActionLink}
                style={{ alignSelf: 'center', marginTop: '2px' }}
                onClick={() => onNavigate(ROUTES.settingsStaff)}
              >
                <span>View all {teamSnapshot.length} team members</span>
                <Symbol name="chevron_right" size={14} />
              </button>
            )}
          </section>
        ))}
    </div>
  );
}
