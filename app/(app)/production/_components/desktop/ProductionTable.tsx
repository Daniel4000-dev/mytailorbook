'use client';

import { useMemo, useState } from 'react';
import { ORDER_STATUSES, STATUS_CONFIG, getNextStatus } from '@/lib/constants';
import { formatCurrency } from '@/lib/formatters';
import { getBalanceOwed, isOverdue, isDueSoon } from '@/lib/types';
import type { Order, OrderStatus } from '@/lib/types';
import { getDeliveredOrdersArchiveAction } from '@/app/actions';
import Symbol from '@/components/ui/Symbol/Symbol';
import WhatsappIcon from '@/components/ui/WhatsappIcon/WhatsappIcon';
import styles from './ProductionTable.module.css';

interface ProductionTableProps {
  orders: Order[];
  shopId?: string;
  searchQuery?: string;
  currency?: string;
  initialStageTab?: 'active' | OrderStatus;
  onOpen: (orderId: string) => void;
  onAdvance: (orderId: string) => void;
  onViewCuttingSlip?: (order: Order) => void;
  onWhatsApp?: (order: Order) => void;
  onRepeatOrder?: (order: Order) => void;
  onViewReceipt?: (order: Order) => void;
  onResetFilters?: () => void;
}

type SortKey = 'default' | 'client' | 'dueDate' | 'balance';
type TableStageTab = 'active' | OrderStatus;
const TABLE_PAGE_SIZE = 25;

function formatDueDate(dueDate?: string): string {
  if (!dueDate) return 'Not set';
  const d = new Date(dueDate);
  if (Number.isNaN(d.getTime())) return 'Not set';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function getStageBadgeClass(status: OrderStatus): string {
  switch (status) {
    case 'Documented':
      return styles.stageDocumented;
    case 'Cutting':
      return styles.stageCutting;
    case 'Sewing':
      return styles.stageSewing;
    case 'Ready':
      return styles.stageReady;
    case 'Delivered':
      return styles.stageDelivered;
    default:
      return styles.stageDocumented;
  }
}

export default function ProductionTable({
  orders,
  shopId,
  searchQuery,
  currency,
  initialStageTab = 'active',
  onOpen,
  onAdvance,
  onViewCuttingSlip,
  onWhatsApp,
  onRepeatOrder,
  onViewReceipt,
  onResetFilters,
}: ProductionTableProps) {
  const [stageTab, setStageTab] = useState<TableStageTab>(initialStageTab);
  const [prevInitialTab, setPrevInitialTab] = useState<TableStageTab>(initialStageTab);
  if (initialStageTab !== prevInitialTab) {
    setPrevInitialTab(initialStageTab);
    setStageTab(initialStageTab);
  }
  const [visibleCount, setVisibleCount] = useState(TABLE_PAGE_SIZE);
  const [archiveOrders, setArchiveOrders] = useState<Order[]>([]);
  const [archivePage, setArchivePage] = useState(0);
  const [archiveHasMore, setArchiveHasMore] = useState(true);
  const [loadingArchive, setLoadingArchive] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({
    key: 'default',
    dir: 'asc',
  });

  const mergedOrders = useMemo(() => {
    if (archiveOrders.length === 0) return orders;
    const seen = new Set(orders.map((o) => o.id));
    const extras = archiveOrders.filter((o) => !seen.has(o.id));
    return extras.length > 0 ? [...orders, ...extras] : orders;
  }, [orders, archiveOrders]);

  const stageCounts = useMemo(() => {
    const counts: Record<TableStageTab, number> = {
      active: 0,
      Documented: 0,
      Cutting: 0,
      Sewing: 0,
      Ready: 0,
      Delivered: 0,
    };
    for (const o of mergedOrders) {
      if (o.status !== 'Delivered') counts.active += 1;
      if (o.status in counts) counts[o.status] += 1;
    }
    return counts;
  }, [mergedOrders]);

  const stageFilteredOrders = useMemo(() => {
    if (stageTab === 'active') return mergedOrders.filter((o) => o.status !== 'Delivered');
    return mergedOrders.filter((o) => o.status === stageTab);
  }, [mergedOrders, stageTab]);

  const handleLoadOlderArchive = async () => {
    if (!shopId || loadingArchive || !archiveHasMore) return;
    setLoadingArchive(true);
    try {
      const res = await getDeliveredOrdersArchiveAction({
        shopId,
        search: searchQuery,
        page: archivePage,
        pageSize: TABLE_PAGE_SIZE,
      });
      if (!res.error && res.orders.length > 0) {
        setArchiveOrders((prev) => {
          const seen = new Set(prev.map((o) => o.id));
          return [...prev, ...res.orders.filter((o) => !seen.has(o.id))];
        });
        setArchivePage((prev) => prev + 1);
        setVisibleCount((prev) => prev + TABLE_PAGE_SIZE);
      }
      setArchiveHasMore(res.hasMore);
    } finally {
      setLoadingArchive(false);
    }
  };

  const toggleSort = (key: 'client' | 'dueDate' | 'balance') => {
    setSort((prev) => {
      if (prev.key !== key) {
        return { key, dir: key === 'balance' ? 'desc' : 'asc' };
      }
      if ((key === 'balance' && prev.dir === 'desc') || (key !== 'balance' && prev.dir === 'asc')) {
        return { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' };
      }
      return { key: 'default', dir: 'asc' };
    });
  };

  const sortedOrders = useMemo(() => {
    if (sort.key === 'default') return stageFilteredOrders;
    const copy = [...stageFilteredOrders];
    const mult = sort.dir === 'asc' ? 1 : -1;
    copy.sort((a, b) => {
      if (sort.key === 'client') {
        return (a.customerName || '').localeCompare(b.customerName || '') * mult;
      }
      if (sort.key === 'balance') {
        return (getBalanceOwed(a) - getBalanceOwed(b)) * mult;
      }
      const timeA = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      const timeB = b.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      const safeA = Number.isNaN(timeA) ? Number.MAX_SAFE_INTEGER : timeA;
      const safeB = Number.isNaN(timeB) ? Number.MAX_SAFE_INTEGER : timeB;
      return (safeA - safeB) * mult;
    });
    return copy;
  }, [stageFilteredOrders, sort]);

  const paginatedOrders = useMemo(
    () => sortedOrders.slice(0, visibleCount),
    [sortedOrders, visibleCount]
  );

  const tabs: Array<{ key: TableStageTab; label: string; count: number }> = [
    { key: 'active', label: 'Active', count: stageCounts.active },
    ...ORDER_STATUSES.map((s) => ({
      key: s as TableStageTab,
      label: STATUS_CONFIG[s]?.label || s,
      count: stageCounts[s],
    })),
  ];

  const handleTabChange = (nextTab: TableStageTab) => {
    setStageTab(nextTab);
    setVisibleCount(TABLE_PAGE_SIZE);
  };

  return (
    <div className={styles.tableCard}>
      <div className={styles.stageTabsBar} role="tablist" aria-label="Filter table by stage">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={stageTab === tab.key}
            className={`${styles.stageTabBtn} ${stageTab === tab.key ? styles.stageTabBtnActive : ''}`}
            onClick={() => handleTabChange(tab.key)}
          >
            <span>{tab.label}</span>
            <span className={styles.stageTabCount}>{tab.count}</span>
          </button>
        ))}
      </div>

      {sortedOrders.length === 0 ? (
        <div className={styles.emptyInner}>
          <Symbol name="checkroom" size={28} />
          <p className={styles.emptyTitle}>
            {stageTab === 'Delivered'
              ? 'No delivered orders match your current filters'
              : 'No matching production orders'}
          </p>
          <p className={styles.emptySub}>
            Try switching stage tabs or clearing your search and filter pills.
          </p>
          {onResetFilters && (
            <button type="button" className={styles.emptyResetBtn} onClick={onResetFilters}>
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div className={styles.tableWrap}>
            <table className={styles.table} aria-label="Production orders table">
              <thead>
                <tr>
                  <th
                    scope="col"
                    aria-sort={sort.key === 'client' ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <button
                      type="button"
                      className={`${styles.sortBtn} ${sort.key === 'client' ? styles.sortBtnActive : ''}`}
                      onClick={() => toggleSort('client')}
                    >
                      <span>Client &amp; Garment</span>
                      <span className={styles.sortArrow} aria-hidden="true">
                        {sort.key === 'client' ? (sort.dir === 'asc' ? '↑' : '↓') : '↕'}
                      </span>
                    </button>
                  </th>
                  <th scope="col">Stage</th>
                  <th scope="col">Assigned Tailor</th>
                  <th
                    scope="col"
                    aria-sort={sort.key === 'dueDate' ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <button
                      type="button"
                      className={`${styles.sortBtn} ${sort.key === 'dueDate' ? styles.sortBtnActive : ''}`}
                      onClick={() => toggleSort('dueDate')}
                    >
                      <span>Due Date</span>
                      <span className={styles.sortArrow} aria-hidden="true">
                        {sort.key === 'dueDate' ? (sort.dir === 'asc' ? '↑' : '↓') : '↕'}
                      </span>
                    </button>
                  </th>
                  <th
                    scope="col"
                    className={styles.thRight}
                    aria-sort={sort.key === 'balance' ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <button
                      type="button"
                      className={`${styles.sortBtn} ${styles.sortBtnRight} ${sort.key === 'balance' ? styles.sortBtnActive : ''}`}
                      onClick={() => toggleSort('balance')}
                    >
                      <span>Balance</span>
                      <span className={styles.sortArrow} aria-hidden="true">
                        {sort.key === 'balance' ? (sort.dir === 'asc' ? '↑' : '↓') : '↕'}
                      </span>
                    </button>
                  </th>
                  <th scope="col" className={styles.thRight}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedOrders.map((order) => {
                  const balance = getBalanceOwed(order);
                  const overdue = isOverdue(order);
                  const dueSoon = !overdue && isDueSoon(order);
                  const nextStatus = getNextStatus(order.status);
                  const isRush = order.priority === 'rush' || order.priority === 'urgent';

                  return (
                    <tr
                      key={order.id}
                      className={styles.row}
                      tabIndex={0}
                      onClick={() => onOpen(order.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpen(order.id);
                        }
                      }}
                    >
                      <td>
                        <div className={styles.clientCell}>
                          <div className={styles.clientNameRow}>
                            <span className={styles.clientName}>
                              {order.customerName || 'Workshop Batch'}
                            </span>
                            {isRush && (
                              <span className={styles.rushPill}>
                                {order.priority === 'rush' ? 'Rush' : 'Urgent'}
                              </span>
                            )}
                          </div>
                          <span className={styles.garmentSub}>
                            {order.styleName ? `${order.styleName} · ` : ''}
                            {order.orderDetails || 'Custom Garment'}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span className={`${styles.stagePill} ${getStageBadgeClass(order.status)}`}>
                          {STATUS_CONFIG[order.status]?.label || order.status}
                        </span>
                      </td>
                      <td>
                        <span className={order.assignedToName ? styles.tailorName : styles.mutedText}>
                          {order.assignedToName || 'Unassigned'}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`${styles.dueText} ${
                            overdue ? styles.dueOverdue : dueSoon ? styles.dueSoon : ''
                          }`}
                        >
                          {overdue ? `Overdue · ${formatDueDate(order.dueDate)}` : formatDueDate(order.dueDate)}
                        </span>
                      </td>
                      <td className={styles.tdRight}>
                        {balance > 0 ? (
                          <span className={styles.owesPill}>
                            {formatCurrency(balance, currency)}
                          </span>
                        ) : (
                          <span className={styles.paidPill}>Paid</span>
                        )}
                      </td>
                      <td className={styles.tdRight} onClick={(e) => e.stopPropagation()}>
                        <div className={styles.actions}>
                          {onViewCuttingSlip && (
                            <button
                              type="button"
                              className={styles.iconBtn}
                              onClick={() => onViewCuttingSlip(order)}
                              aria-label={`Cutting slip for ${order.customerName || 'order'}`}
                              title="View Cutting Slip"
                            >
                              <Symbol name="content_cut" size={14} />
                            </button>
                          )}
                          {onWhatsApp && !order.isInternalBatch && (
                            <button
                              type="button"
                              className={styles.whatsappBtn}
                              onClick={() => onWhatsApp(order)}
                              aria-label={`WhatsApp ${order.customerName || 'client'}`}
                              title="Send WhatsApp progress update"
                            >
                              <WhatsappIcon size={14} />
                            </button>
                          )}
                          {nextStatus ? (
                            <button
                              type="button"
                              className={styles.advanceBtn}
                              onClick={() => onAdvance(order.id)}
                              title={`Move to ${STATUS_CONFIG[nextStatus]?.label || nextStatus}`}
                            >
                              <span>{STATUS_CONFIG[nextStatus]?.label || nextStatus}</span>
                              <Symbol name="arrow_forward" size={12} />
                            </button>
                          ) : (
                            <>
                              {onViewReceipt && (
                                <button
                                  type="button"
                                  className={styles.iconBtn}
                                  onClick={() => onViewReceipt(order)}
                                  aria-label={`Receipt for ${order.customerName || 'order'}`}
                                  title="View Receipt"
                                >
                                  <Symbol name="receipt_long" size={14} />
                                </button>
                              )}
                              {onRepeatOrder && !order.isInternalBatch && (
                                <button
                                  type="button"
                                  className={styles.advanceBtn}
                                  onClick={() => onRepeatOrder(order)}
                                  title={`Start a repeat order for ${order.customerName || 'client'}`}
                                >
                                  <Symbol name="add" size={12} />
                                  <span>Repeat</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className={styles.tableFooter}>
            <span className={styles.footerCount}>
              Showing {paginatedOrders.length} of {sortedOrders.length}{' '}
              {sortedOrders.length === 1 ? 'order' : 'orders'}
            </span>
            {sortedOrders.length > paginatedOrders.length ? (
              <button
                type="button"
                className={styles.loadMoreBtn}
                onClick={() => setVisibleCount((prev) => prev + TABLE_PAGE_SIZE)}
              >
                Show {Math.min(TABLE_PAGE_SIZE, sortedOrders.length - paginatedOrders.length)} more ({sortedOrders.length - paginatedOrders.length} remaining)
              </button>
            ) : stageTab === 'Delivered' && shopId && archiveHasMore && sortedOrders.length >= TABLE_PAGE_SIZE ? (
              <button
                type="button"
                className={styles.loadMoreBtn}
                onClick={handleLoadOlderArchive}
                disabled={loadingArchive}
              >
                {loadingArchive ? 'Loading older deliveries…' : 'Load older deliveries from archive'}
              </button>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}

