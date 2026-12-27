import { useState } from 'react';
import Link from 'next/link';
import { ORDER_STATUSES, STATUS_CONFIG } from '@/lib/constants';
import { ROUTES } from '@/lib/routes';
import FilterPill from '@/components/ui/FilterPill/FilterPill';
import Symbol from '@/components/ui/Symbol/Symbol';
import type { Order, OrderStatus, Role, User } from '@/lib/types';
import StageBanner from './StageBanner';
import OrderListCard from '../OrderListCard';
import styles from '../ProductionBoard.module.css';

export const ALL_FILTER = 'All' as const;
export type StageFilter = typeof ALL_FILTER | OrderStatus;

interface StageListProps {
  stageFilter: StageFilter;
  setStageFilter: (filter: StageFilter) => void;
  visibleStages: OrderStatus[];
  hasAnyVisible: boolean;
  searchQuery: string;
  getOrdersByStatus: (status: OrderStatus) => Order[];
  stageVisibleCounts: Partial<Record<OrderStatus, number>>;
  stagePageSize: number;
  onShowMore: (status: OrderStatus) => void;
  userRole: Role;
  staffMembers: User[];
  onOpen: (orderId: string) => void;
  onAdvance: (orderId: string) => void;
  onRevert: (orderId: string) => void;
  onReassign: (orderId: string, staffUid: string, staffName: string) => void;
  onBatchClick?: (batchId: string) => void;
  onViewCuttingSlip?: (order: Order) => void;
  onWhatsApp?: (order: Order) => void;
  onResetFilters?: () => void;
  isFiltered?: boolean;
}

/** Stage filter pills, then vertical stage-by-stage sections of compact
 *  cards — the mobile production view. Each card carries its own Move
 *  Back/Move to X footer buttons in place of desktop's drag-and-drop. */
const SWIPE_HINT_STORAGE_KEY = 'mtb_dismissed_prod_swipe_hint_v1';

export default function StageList({
  stageFilter,
  setStageFilter,
  visibleStages,
  hasAnyVisible,
  searchQuery,
  getOrdersByStatus,
  stageVisibleCounts,
  stagePageSize,
  onShowMore,
  userRole,
  staffMembers,
  onOpen,
  onAdvance,
  onRevert,
  onReassign,
  onBatchClick,
  onViewCuttingSlip,
  onWhatsApp,
  onResetFilters,
  isFiltered,
}: StageListProps) {
  const [collapsedStages, setCollapsedStages] = useState<Record<string, boolean>>({});
  const [showSwipeHint, setShowSwipeHint] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(SWIPE_HINT_STORAGE_KEY) !== '1';
    } catch {
      return false;
    }
  });

  const dismissSwipeHint = () => {
    setShowSwipeHint(false);
    try {
      window.localStorage.setItem(SWIPE_HINT_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const toggleStageCollapse = (status: OrderStatus) => {
    setCollapsedStages((prev) => ({
      ...prev,
      [status]: !prev[status],
    }));
  };

  return (
    <>
      <div className={styles.stageSegmentedWrap}>
        <div className={styles.stageSegmentedControl} role="tablist" aria-label="Filter stages">
          <button
            type="button"
            role="tab"
            aria-selected={stageFilter === ALL_FILTER}
            className={`${styles.stageSegmentBtn} ${stageFilter === ALL_FILTER ? styles.stageSegmentActive : ''}`}
            onClick={() => setStageFilter(ALL_FILTER)}
          >
            <span>All</span>
          </button>
          {ORDER_STATUSES.map((status) => {
            const count = getOrdersByStatus(status).length;
            const isActive = stageFilter === status;
            return (
              <button
                key={status}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`${styles.stageSegmentBtn} ${isActive ? styles.stageSegmentActive : ''}`}
                onClick={() => setStageFilter(isActive ? ALL_FILTER : status)}
              >
                <span>{STATUS_CONFIG[status].label}</span>
                {count > 0 && <span className={styles.stageSegmentCount}>{count}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {showSwipeHint && hasAnyVisible && (
        <div
          role="note"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            margin: '8px 0 10px',
            padding: '8px 12px',
            borderRadius: '12px',
            background: 'rgba(67, 56, 202, 0.08)',
            border: '1px solid rgba(67, 56, 202, 0.16)',
            fontSize: '12px',
            color: 'var(--sf-text-secondary)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', lineHeight: 1.35 }}>
            <Symbol name="arrow_forward" size={14} style={{ color: '#4338CA', flexShrink: 0 }} />
            <span>Tip: Swipe right on any order card to move it forward, or swipe left to move it back.</span>
          </span>
          <button
            type="button"
            onClick={dismissSwipeHint}
            aria-label="Dismiss swipe tip"
            style={{
              background: 'transparent',
              border: 'none',
              color: '#4338CA',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              flexShrink: 0,
              padding: '2px 6px',
            }}
          >
            Got it
          </button>
        </div>
      )}

      {!hasAnyVisible ? (
        <div className={styles.workshopEmptyContainer}>
          <div className={styles.workshopCrest}>
            <div className={styles.workshopCrestHalo} />
            <div className={styles.crestShears}>
              <Symbol name="content_cut" size={26} />
            </div>
            <div className={styles.crestNeedle}>
              <Symbol name="needle" size={22} />
            </div>
          </div>
          <h3 className={styles.workshopEmptyTitle}>
            {searchQuery || isFiltered ? 'No garments match filter' : 'Workshop floor is clear'}
          </h3>
          <p className={styles.workshopEmptyDesc}>
            {searchQuery
              ? `No active orders found matching "${searchQuery}". Reset filters to see all production orders.`
              : isFiltered
              ? 'No orders found for the selected stage or criteria. Try clearing filters to view other orders in production.'
              : 'Every stitch and cut is accounted for. New garment orders and batch commissions will appear here as they enter production.'}
          </p>
          {isFiltered && onResetFilters ? (
            <button
              type="button"
              className={styles.resetFiltersBtn}
              onClick={onResetFilters}
            >
              <Symbol name="close" size={13} />
              <span>Reset Search & Filters</span>
            </button>
          ) : (
            <div className={styles.workshopActionRow}>
              <Link href={ROUTES.orderNew} className={styles.workshopNewOrderBtn}>
                <Symbol name="add" size={16} />
                <span>New Garment Order</span>
              </Link>
            </div>
          )}
        </div>
      ) : (
        visibleStages.map((status) => {
          const stageOrders = getOrdersByStatus(status);
          if (stageOrders.length === 0) return null;
          const isCollapsible = stageFilter === ALL_FILTER;
          const isCollapsed = Boolean(isCollapsible && collapsedStages[status]);
          const visibleCount = stageVisibleCounts[status] ?? stagePageSize;
          const shown = stageOrders.slice(0, visibleCount);
          return (
            <section key={status} className={styles.stageSection}>
              <StageBanner
                status={status}
                count={stageOrders.length}
                isCollapsible={isCollapsible}
                isCollapsed={isCollapsed}
                onToggleCollapse={() => toggleStageCollapse(status)}
              />
              {!isCollapsed && (
                <>
                  <div className={styles.cardList}>
                    {shown.map((order, i) => (
                      <OrderListCard
                        key={order.id}
                        order={order}
                        userRole={userRole}
                        index={i}
                        onOpen={() => onOpen(order.id)}
                        onAdvance={() => onAdvance(order.id)}
                        onRevert={() => onRevert(order.id)}
                        staffMembers={staffMembers}
                        onReassign={onReassign}
                        onBatchClick={onBatchClick}
                        onViewCuttingSlip={onViewCuttingSlip}
                        onWhatsApp={onWhatsApp}
                      />
                    ))}
                  </div>
                  {stageOrders.length > visibleCount && (
                    <button
                      type="button"
                      className={styles.showMoreBtn}
                      onClick={() => onShowMore(status)}
                    >
                      Show {Math.min(stagePageSize, stageOrders.length - visibleCount)} more (
                      {stageOrders.length - visibleCount} remaining)
                    </button>
                  )}
                </>
              )}
            </section>
          );
        })
      )}
      {/* Reserves clearance below the last card for the floating create FAB
          (mobile only — the FAB doesn't exist on desktop), so it never sits
          on top of a card's own "Move to X" action. */}
      {hasAnyVisible && <div className={styles.fabClearance} />}
    </>
  );
}
