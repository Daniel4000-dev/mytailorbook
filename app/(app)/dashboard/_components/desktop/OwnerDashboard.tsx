'use client';

import { useState, useMemo } from 'react';
import Image from 'next/image';
import { useData } from '@/contexts/DataContext';
import type { Order } from '@/lib/types';
import { CRAFT_ROLE_LABELS } from '@/lib/types';
import { formatCurrency, getCurrencySymbol, getShopCurrency } from '@/lib/formatters';
import { useOwnerDashboardData } from '../../_hooks/useOwnerDashboardData';
import { useOpenLoops } from '../../_hooks/useOpenLoops';
import { useShowroomStockMetrics } from '../../_hooks/useShowroomStockMetrics';
import QuickCommandHub from '../QuickCommandHub';
import TodayPrioritiesWidget from '../TodayPrioritiesWidget';
import ProfileSetupProgress from '../ProfileSetupProgress';
import AtelierFirstWinCard from '../AtelierFirstWinCard';
import pageStyles from '../../page.module.css';
import styles from './OwnerDashboard.module.css';
import Symbol from '@/components/ui/Symbol/Symbol';
import { ROUTES } from '@/lib/routes';

// ============================================================
// Owner Dashboard — desktop (Executive Atelier Command Center)
// ============================================================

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

  const showroomMetrics = useShowroomStockMetrics(currentShop?.id, isRtw || isHybrid);

  const {
    hideCollected,
    hideProjected,
    toggleHideCollected,
    collected,
    monthlyRevenue,
    urgentCount,
    dueTodayCount,
    uncutFabricsCount,
    inProductionCount,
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
    if (todayRegisterSales.length > 0) return todayRegisterSales.slice(0, 5);
    return orders.slice(0, 5);
  }, [orders, todayRegisterSales]);

  return (
    <div className={styles.content}>
      {/* Hero: Dominant Atelier Financial & Operational Command */}
      <div className={styles.hero}>
        {/* Tailor's Hand-Basting Pick-Stitch Border */}
        <div className={styles.heroStitchBorder} aria-hidden="true" />

        {/* Sartorial Heritage Watermark Crest */}
        <div className={styles.heroWatermark} aria-hidden="true">
          {isRtw ? (
            <svg width="220" height="220" viewBox="0 0 180 180" fill="none" xmlns="http://www.w3.org/2000/svg">
              <circle cx="90" cy="90" r="82" stroke="white" strokeWidth="1" strokeDasharray="3 3" opacity="0.4" />
              <circle cx="90" cy="90" r="70" stroke="white" strokeWidth="0.7" opacity="0.3" />
              <circle cx="90" cy="90" r="54" stroke="white" strokeWidth="1" strokeDasharray="6 4" opacity="0.35" />
              {/* Boutique Hanger Hook */}
              <path d="M90 46 C83 46 78 51 78 58 C78 65 88 67 90 75 L90 82" stroke="white" strokeWidth="2.5" strokeLinecap="round" opacity="0.7" />
              {/* Boutique Hanger Body & Crossbar */}
              <path d="M90 82 L38 122 C35 124 37 128 41 128 L139 128 C143 128 145 124 142 122 Z" stroke="white" strokeWidth="2.5" strokeLinejoin="round" opacity="0.65" />
              <line x1="46" y1="128" x2="134" y2="128" stroke="white" strokeWidth="1.5" strokeDasharray="4 3" opacity="0.5" />
              {/* Center Diamond Gem */}
              <circle cx="90" cy="105" r="3.5" fill="white" opacity="0.8" />
              {/* Vertical boutique axis */}
              <path d="M90 20V160" stroke="white" strokeWidth="1" strokeDasharray="4 3" opacity="0.3" />
            </svg>
          ) : (
            <svg width="220" height="220" viewBox="0 0 180 180" fill="none" xmlns="http://www.w3.org/2000/svg">
              <circle cx="90" cy="90" r="82" stroke="white" strokeWidth="1" strokeDasharray="3 3" opacity="0.4" />
              <circle cx="90" cy="90" r="70" stroke="white" strokeWidth="0.7" opacity="0.3" />
              <circle cx="90" cy="90" r="54" stroke="white" strokeWidth="1" strokeDasharray="6 4" opacity="0.35" />
              <circle cx="90" cy="90" r="38" stroke="white" strokeWidth="0.7" opacity="0.25" />
              <path d="M50 130L130 50" stroke="white" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
              <path d="M130 130L50 50" stroke="white" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
              <circle cx="48" cy="132" r="14" stroke="white" strokeWidth="2" opacity="0.5" />
              <circle cx="132" cy="132" r="14" stroke="white" strokeWidth="2" opacity="0.5" />
              <circle cx="90" cy="90" r="4.5" fill="white" opacity="0.8" />
              <path d="M90 20V160" stroke="white" strokeWidth="1.2" strokeDasharray="4 3" opacity="0.45" />
              <ellipse cx="90" cy="30" rx="3" ry="7" stroke="white" strokeWidth="1.2" opacity="0.7" />
            </svg>
          )}
        </div>

        <div className={styles.heroTop}>
          <div className={styles.heroIdentity}>
            <span className={styles.heroShopName}>{currentShop?.name || 'My Shop'}</span>
          </div>
          <div className={styles.heroPrimaryStat}>
            <div className={styles.heroPrimaryLabelRow}>
              <span className={styles.heroPrimaryLabel}>Collected This Month</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleHideCollected();
                }}
                className={styles.heroPrivacyBtn}
                title={hideCollected ? 'Show Balance' : 'Hide Balance'}
                aria-label={hideCollected ? 'Show Balance' : 'Hide Balance'}
              >
                {hideCollected ? (
                  <Symbol name="visibility_off" size={15} />
                ) : (
                  <Symbol name="visibility" size={15} />
                )}
              </button>
            </div>
            <span
              className={styles.heroPrimaryValue}
              onClick={() => onNavigate(ROUTES.reports)}
              style={{ cursor: 'pointer' }}
              title="Open Financial Intelligence"
            >
              {hideCollected ? '******' : formatCurrency(collected, currentShop?.currency)}
            </span>
          </div>
        </div>

        {/* Hybrid Segmented Lens Switcher */}
        {isHybrid && (
          <div className={styles.hybridToggleWrap}>
            <div className={styles.hybridToggle} role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={hybridLens === 'bespoke'}
                className={`${styles.hybridToggleBtn} ${hybridLens === 'bespoke' ? styles.hybridToggleBtnActive : ''}`}
                onClick={() => setHybridLens('bespoke')}
              >
                Bespoke Studio
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={hybridLens === 'rtw'}
                className={`${styles.hybridToggleBtn} ${hybridLens === 'rtw' ? styles.hybridToggleBtnActive : ''}`}
                onClick={() => setHybridLens('rtw')}
              >
                Showroom Rack
              </button>
            </div>
          </div>
        )}

        <div className={styles.heroMain}>
          {isRtw || (isHybrid && hybridLens === 'rtw') ? (
            <div className={styles.heroStatRow}>
              <div
                className={styles.heroStat}
                onClick={() => onNavigate(ROUTES.stock)}
                style={{ cursor: 'pointer' }}
              >
                <div className={styles.heroStatLabelRow}>
                  <span className={styles.heroStatLabel}>On Rack Stock</span>
                  <Symbol name="storefront" size={13} />
                </div>
                <span className={styles.heroStatValue}>
                  {showroomMetrics.totalPieces} pcs
                </span>
              </div>

              <div className={styles.heroStatDivider} />

              <div
                className={styles.heroStat}
                onClick={() => onNavigate(ROUTES.stock)}
                style={{ cursor: 'pointer' }}
              >
                <div className={styles.heroStatLabelRow}>
                  <span className={styles.heroStatLabel}>Low Stock Alerts</span>
                  <Symbol name="warning" size={13} />
                </div>
                <span className={`${styles.heroStatValue} ${showroomMetrics.lowStockCount > 0 ? styles.heroStatDanger : ''}`}>
                  {showroomMetrics.lowStockCount}
                </span>
              </div>

              <div className={styles.heroStatDivider} />

              <div
                className={styles.heroStat}
                onClick={() => onNavigate(ROUTES.collections)}
                style={{ cursor: 'pointer' }}
              >
                <div className={styles.heroStatLabelRow}>
                  <span className={styles.heroStatLabel}>Balances Owed</span>
                  <Symbol name="account_balance_wallet" size={13} />
                </div>
                <span className={`${styles.heroStatValue} ${debtorsCount > 0 ? styles.heroStatDue : ''}`}>
                  {hideCollected || hideProjected ? '******' : formatCurrency(debtTotal, currentShop?.currency)}
                </span>
              </div>

              <div className={styles.heroStatDivider} />

              <div
                className={styles.heroStat}
                onClick={() => onNavigate(ROUTES.stock)}
                style={{ cursor: 'pointer' }}
              >
                <div className={styles.heroStatLabelRow}>
                  <span className={styles.heroStatLabel}>Counter POS</span>
                  <Symbol name="point_of_sale" size={13} />
                </div>
                <span className={styles.heroStatValue}>
                  Open
                </span>
              </div>
            </div>
          ) : (
            <div className={styles.heroStatRow}>
              <div
                className={styles.heroStat}
                onClick={() => onNavigate('/collections')}
                style={{ cursor: 'pointer' }}
              >
                <div className={styles.heroStatLabelRow}>
                  <span className={styles.heroStatLabel}>Balances Owed</span>
                  <Symbol name="account_balance_wallet" size={13} />
                </div>
                <span className={`${styles.heroStatValue} ${debtorsCount > 0 ? styles.heroStatDue : ''}`}>
                  {hideCollected || hideProjected ? '******' : formatCurrency(debtTotal, currentShop?.currency)}
                </span>
              </div>

              <div className={styles.heroStatDivider} />

              <div
                className={styles.heroStat}
                onClick={() => onNavigate('/fabrics')}
                style={{ cursor: 'pointer' }}
              >
                <div className={styles.heroStatLabelRow}>
                  <span className={styles.heroStatLabel}>Uncut Fabrics</span>
                  <Symbol name="texture" size={13} />
                </div>
                <span className={`${styles.heroStatValue} ${uncutFabricsCount > 0 ? styles.heroStatDanger : ''}`}>
                  {uncutFabricsCount}
                </span>
              </div>

              <div className={styles.heroStatDivider} />

              <div className={styles.heroStat}>
                <span className={styles.heroStatLabel}>Overdue & Rush</span>
                <span className={`${styles.heroStatValue} ${urgentCount > 0 ? styles.heroStatDanger : ''}`}>
                  {urgentCount}
                </span>
              </div>

              <div className={styles.heroStatDivider} />

              <div className={styles.heroStat}>
                <span className={styles.heroStatLabel}>Due Today</span>
                <span className={`${styles.heroStatValue} ${dueTodayCount > 0 ? styles.heroStatDue : ''}`}>
                  {dueTodayCount}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Monthly Target Progress */}
        <div style={{ marginTop: '24px', paddingTop: '20px', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
          {currentShop?.monthlyRevenueTarget ? (
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginBottom: '8px',
                  color: '#ffffff',
                  fontSize: '14px',
                }}
              >
                <span style={{ fontWeight: 500 }}>Monthly Revenue Target</span>
                <span style={{ fontFamily: 'var(--sf-font-numeric)' }}>
                  {hideCollected ? '******' : formatCurrency(monthlyRevenue, currentShop?.currency)} /{' '}
                  {hideCollected
                    ? '******'
                    : formatCurrency(currentShop.monthlyRevenueTarget, currentShop?.currency)}
                </span>
              </div>
              <div
                style={{
                  width: '100%',
                  height: '8px',
                  backgroundColor: 'rgba(255,255,255,0.15)',
                  borderRadius: '4px',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.min(
                      100,
                      (monthlyRevenue / currentShop.monthlyRevenueTarget) * 100
                    )}%`,
                    height: '100%',
                    backgroundColor:
                      monthlyRevenue >= currentShop.monthlyRevenueTarget
                        ? 'var(--sf-accent-emerald)'
                        : '#ffffff',
                    borderRadius: '4px',
                    transition: 'width 0.5s ease-out',
                  }}
                />
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ color: '#ffffff' }}>
                <span style={{ display: 'block', fontWeight: 500, fontSize: '14px' }}>
                  Set Monthly Sales Goal
                </span>
                <span style={{ display: 'block', fontSize: '12px', color: 'rgba(255,255,255,0.7)', marginTop: '2px' }}>
                  Track target revenue directly on your dashboard.
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/settings/studio')}
                style={{
                  background: '#ffffff',
                  color: '#1E1B4B',
                  padding: '7px 16px',
                  borderRadius: '16px',
                  fontSize: '13px',
                  fontWeight: 700,
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                Set Goal
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Shop First-Win Launchpad (Shown when shop is new on Day 1) */}
      {isDayOne && (
        <AtelierFirstWinCard
          shopName={currentShop?.name || 'Your Shop'}
          onNavigate={onNavigate}
          businessMode={businessMode}
          shopSlug={currentShop?.slug || currentShop?.id}
        />
      )}

      {/* Complete Profile Setup Progress Status (Auto-hides when 100% complete) */}
      <ProfileSetupProgress
        onNavigate={onNavigate}
        businessMode={businessMode}
        stockCount={showroomMetrics.totalPieces}
      />

      {/* Master Actions & Atelier Switchboard */}
      <QuickCommandHub
        onNavigate={onNavigate}
        uncutFabricsCount={uncutFabricsCount}
        inProductionCount={inProductionCount}
        fittingsTodayCount={dueTodayCount}
        customersCount={customers?.length || 0}
        debtorsCount={debtorsCount}
        debtTotal={debtTotal}
        businessMode={businessMode}
        shopSlug={currentShop?.slug || currentShop?.id}
        stockCount={showroomMetrics.totalPieces}
      />

      {/* 2-Column Command Workspace (Unlocked when orders or showroom stock are active) */}
      {(isRtw ? showroomMetrics.totalPieces > 0 || orders.length > 0 : orders.length > 0) && (
        <div className={styles.twoCol}>
          <div className={styles.mainCol}>
            {/* RTW Counter Register / Today's POS Sales */}
            {isRtw && (
              <div className={pageStyles.registerCard}>
                <div className={pageStyles.registerHeader}>
                  <div className={pageStyles.registerTitleRow}>
                    <Symbol name="point_of_sale" size={16} className={pageStyles.registerIcon} />
                    <span className={pageStyles.registerTitle}>Today&apos;s Counter Sales</span>
                    {todayRegisterSales.length > 0 && (
                      <span className={pageStyles.registerBadge}>
                        {todayRegisterSales.length} {todayRegisterSales.length === 1 ? 'Sale' : 'Sales'}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className={pageStyles.teamBenchLink}
                    onClick={() => onNavigate(ROUTES.stock)}
                  >
                    <span>Open POS</span>
                    <Symbol name="chevron_right" size={14} />
                  </button>
                </div>

                {recentRegisterSales.length > 0 ? (
                  <div className={pageStyles.registerList}>
                    {recentRegisterSales.map((sale) => {
                      const timeLabel = sale.createdAt
                        ? new Date(sale.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : '';
                      const cleanDetails = (sale.orderDetails || '')
                        .replace(/^POS Sale:\s*/i, '')
                        .slice(0, 48);
                      const rawMethod = (sale.payments?.[0] as { method?: string } | undefined)?.method;
                      const paymentMethod = rawMethod
                        ? (rawMethod === 'pos' ? 'Card' : rawMethod.toUpperCase())
                        : 'PAID';

                      return (
                        <button
                          key={sale.id}
                          type="button"
                          className={pageStyles.registerRow}
                          onClick={() => onNavigate(ROUTES.receipt(sale.id))}
                          aria-label={`View receipt for ${sale.customerName || 'Retail Customer'}`}
                        >
                          <div className={pageStyles.registerRowLeft}>
                            <span className={pageStyles.registerCustomer}>
                              {sale.customerName || 'Retail Walk-In'}
                            </span>
                            <span className={pageStyles.registerDetails}>
                              {timeLabel ? `${timeLabel} • ` : ''}{cleanDetails || 'Counter purchase'}
                            </span>
                          </div>
                          <div className={pageStyles.registerRowRight}>
                            <span className={pageStyles.registerAmount}>
                              {formatCurrency(sale.totalBill, currentShop?.currency)}
                            </span>
                            <span className={pageStyles.registerMethodBadge}>
                              {paymentMethod}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className={pageStyles.registerEmptyState}>
                    <Symbol name="receipt_long" size={24} style={{ opacity: 0.4 }} />
                    <span className={pageStyles.registerEmptyText}>
                      No counter sales recorded yet today. Ring up sales at the counter with Counter POS to generate instant digital receipts.
                    </span>
                    <button
                      type="button"
                      className={pageStyles.registerPosBtn}
                      onClick={() => onNavigate(ROUTES.stock)}
                    >
                      <Symbol name="point_of_sale" size={16} />
                      <span>Open Counter POS</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Store Team / Artisan Bench Workload */}
            {teamSnapshot.length === 0 ? (
              <div className={pageStyles.teamInviteCard}>
                <div className={pageStyles.teamInviteLeft}>
                  <div className={pageStyles.teamInviteIconWrap}>
                    <Symbol name={isRtw ? 'storefront' : 'group_add'} size={18} />
                  </div>
                  <div>
                    <span className={pageStyles.teamInviteTitle}>
                      {isRtw ? 'Add Sales Associates & Store Staff' : 'Delegate to Apprentices & Tailors'}
                    </span>
                    <span className={pageStyles.teamInviteSub}>
                      {isRtw
                        ? 'Invite cashiers and store attendants to process counter sales and manage floor stock'
                        : 'Assign garments by craft role & track completed pieces'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className={pageStyles.teamInviteBtn}
                  onClick={() => onNavigate('/settings/staff')}
                >
                  {isRtw ? 'Add Staff' : 'Add Team'}
                </button>
              </div>
            ) : (
              <div className={pageStyles.teamBenchCard}>
                <div className={pageStyles.teamBenchHeader}>
                  <div className={pageStyles.teamBenchTitleRow}>
                    <Symbol name="group" size={16} className={pageStyles.teamBenchIcon} />
                    <span className={pageStyles.teamBenchTitle}>
                      {isRtw ? 'Store Staff' : 'Team Workload'}
                    </span>
                    <span className={pageStyles.teamBenchBadge}>
                      {teamSnapshot.length} {isRtw ? (teamSnapshot.length === 1 ? 'Member' : 'Members') : (teamSnapshot.length === 1 ? 'Tailor' : 'Tailors')}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={pageStyles.teamBenchLink}
                    onClick={() => onNavigate('/settings/staff')}
                  >
                    <span>Manage</span>
                    <Symbol name="chevron_right" size={14} />
                  </button>
                </div>
                <div className={styles.teamGrid}>
                  {teamSnapshot.map(({ staff, active, overdue, completed }) => (
                    <button
                      key={staff.uid}
                      className={pageStyles.teamCard}
                      onClick={() => onNavigate(isRtw ? '/settings/staff' : `/production?staff=${staff.uid}`)}
                      type="button"
                    >
                      <div className={pageStyles.teamCardLeft}>
                        {staff.avatarUrl ? (
                          <Image
                            src={staff.avatarUrl}
                            alt=""
                            width={38}
                            height={38}
                            className={pageStyles.teamAvatarImage}
                          />
                        ) : (
                          <div className={pageStyles.teamAvatar}>{staff.name[0]}</div>
                        )}
                        <div className={pageStyles.teamInfo}>
                          <div className={pageStyles.teamNameRow}>
                            <span className={pageStyles.teamName}>{staff.name}</span>
                            <span className={pageStyles.craftBadge}>
                              {isRtw
                                ? (staff.craftRole === 'general' ? 'Store Staff' : (CRAFT_ROLE_LABELS[staff.craftRole || 'general'] || 'Store Staff'))
                                : CRAFT_ROLE_LABELS[staff.craftRole || 'tailor']}
                            </span>
                          </div>
                          <span className={pageStyles.teamCompletedNote}>
                            {isRtw
                              ? (staff.active !== false ? 'Active' : 'Deactivated')
                              : `${completed} completed piece${completed === 1 ? '' : 's'}`}
                          </span>
                        </div>
                      </div>

                      <div className={pageStyles.teamCardRight}>
                        {isRtw ? (
                          <div className={pageStyles.teamBadges}>
                            <span className={pageStyles.teamActiveBadge}>
                              <span className={pageStyles.badgeDot} />
                              {staff.active !== false ? 'Active' : 'Inactive'}
                            </span>
                          </div>
                        ) : (
                          <div className={pageStyles.teamBadges}>
                            <span className={pageStyles.teamActiveBadge}>
                              <span className={pageStyles.badgeDot} />
                              {active} Active
                            </span>
                            {overdue > 0 && (
                              <span className={pageStyles.teamOverdueBadge}>
                                <span className={pageStyles.badgeAlertDot} />
                                {overdue} Overdue
                              </span>
                            )}
                          </div>
                        )}
                        <Symbol name="chevron_right" size={16} className={pageStyles.teamChevron} />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className={styles.rail}>
            {/* Today's Schedule & Workshop Priorities */}
            <TodayPrioritiesWidget loops={openLoops} onNavigate={onNavigate} />
          </div>
        </div>
      )}
    </div>
  );
}
