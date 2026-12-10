'use client';

import { useState, useMemo, useEffect, useDeferredValue } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useData } from '@/contexts/DataContext';
import PageLayout from '@/components/layout/PageLayout/PageLayout';
import TopBar from '@/components/layout/TopBar/TopBar';
import NotificationBell from '@/components/layout/NotificationBell/NotificationBell';
import Symbol from '@/components/ui/Symbol/Symbol';
import Skeleton from '@/components/ui/Skeleton/Skeleton';
import EmptyState from '@/components/ui/EmptyState/EmptyState';
import FabricCard from './_components/FabricCard';
import FabricDetailSheet from './_components/FabricDetailSheet';
import CuttingBenchInspector from './_components/CuttingBenchInspector';
import CuttingSlipModal from '../production/_components/CuttingSlipModal';
import type { Order, Customer } from '@/lib/types';
import { ROUTES } from '@/lib/routes';
import {
  filterFabricOrders,
  extractYardage,
  isOrderOverdue,
  type FabricStageFilter,
  type FabricMaterialSourceFilter,
  type FabricPhotoFilter,
  type FabricSortOption,
} from './utils';
import styles from './page.module.css';

const VIEW_MODE_KEY = 'msb_fabrics_view_mode';

const STATUS_LABELS: Record<string, string> = {
  Documented: 'Waiting to Cut',
  Cutting: 'On the Shears',
  Sewing: 'In Sewing',
  Ready: 'Ready',
  Delivered: 'Delivered',
};

function formatShortDate(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  } catch {
    return dateStr;
  }
}

export default function FabricsPage() {
  const router = useRouter();
  const { orders: activeOrders, customers, isLoaded } = useData();

  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [stageFilter, setStageFilter] = useState<FabricStageFilter>('uncut');
  const [showNoPhoto] = useState(true);
  const [materialSource, setMaterialSource] = useState<FabricMaterialSourceFilter>('all');
  const [photoFilter, setPhotoFilter] = useState<FabricPhotoFilter>('all');
  const [sortBy, setSortBy] = useState<FabricSortOption>('priority');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [sheetOrder, setSheetOrder] = useState<Order | null>(null);
  const [cuttingSlipOrder, setCuttingSlipOrder] = useState<Order | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(VIEW_MODE_KEY);
      if (saved === 'grid' || saved === 'list') {
        setViewMode(saved);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const handleSetViewMode = (mode: 'grid' | 'list') => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(VIEW_MODE_KEY, mode);
    } catch {
      // Ignore storage access errors
    }
  };

  // Mobile filtered list (preserves exact mobile behavior)
  const mobileFiltered = useMemo(() => {
    return filterFabricOrders(activeOrders, {
      search: deferredSearch,
      stageFilter,
      showNoPhoto,
    });
  }, [activeOrders, deferredSearch, stageFilter, showNoPhoto]);

  // Desktop filtered list (supports material source, photo filter, and sort)
  const desktopFiltered = useMemo(() => {
    return filterFabricOrders(activeOrders, {
      search: deferredSearch,
      stageFilter,
      showNoPhoto,
      materialSource,
      photoFilter,
      sortBy,
    });
  }, [activeOrders, deferredSearch, stageFilter, showNoPhoto, materialSource, photoFilter, sortBy]);

  // Stage counts for badges & KPI pills
  const uncutCount = useMemo(
    () =>
      activeOrders.filter(
        (o) =>
          o.status === 'Documented' &&
          (showNoPhoto || (o.images && o.images.length > 0))
      ).length,
    [activeOrders, showNoPhoto]
  );

  const cuttingCount = useMemo(
    () =>
      activeOrders.filter(
        (o) =>
          o.status === 'Cutting' &&
          (showNoPhoto || (o.images && o.images.length > 0))
      ).length,
    [activeOrders, showNoPhoto]
  );

  const sewingCount = useMemo(
    () =>
      activeOrders.filter(
        (o) =>
          o.status === 'Sewing' &&
          (showNoPhoto || (o.images && o.images.length > 0))
      ).length,
    [activeOrders, showNoPhoto]
  );

  const priorityCount = useMemo(
    () =>
      activeOrders.filter(
        (o) =>
          o.status !== 'Delivered' &&
          (o.priority === 'rush' || o.priority === 'urgent')
      ).length,
    [activeOrders]
  );

  const missingPhotoCount = useMemo(
    () =>
      activeOrders.filter(
        (o) => o.status !== 'Delivered' && (!o.images || o.images.length === 0)
      ).length,
    [activeOrders]
  );

  const allCount = useMemo(
    () =>
      activeOrders.filter(
        (o) =>
          o.status !== 'Delivered' &&
          (showNoPhoto || (o.images && o.images.length > 0))
      ).length,
    [activeOrders, showNoPhoto]
  );

  // Active order for desktop sticky CuttingBenchInspector
  const activeInspectorIndex = useMemo(() => {
    if (desktopFiltered.length === 0) return -1;
    if (selectedOrderId) {
      const idx = desktopFiltered.findIndex((o) => o.id === selectedOrderId);
      if (idx !== -1) return idx;
    }
    return 0;
  }, [desktopFiltered, selectedOrderId]);

  const activeInspectorOrder =
    activeInspectorIndex >= 0 ? desktopFiltered[activeInspectorIndex] : null;

  const handleInspectorPrev = () => {
    if (activeInspectorIndex > 0) {
      setSelectedOrderId(desktopFiltered[activeInspectorIndex - 1].id);
    }
  };

  const handleInspectorNext = () => {
    if (activeInspectorIndex >= 0 && activeInspectorIndex < desktopFiltered.length - 1) {
      setSelectedOrderId(desktopFiltered[activeInspectorIndex + 1].id);
    }
  };

  const hasDesktopExtraFilters =
    Boolean(search.trim()) || materialSource !== 'all' || photoFilter !== 'all';

  const resetDesktopFilters = () => {
    setSearch('');
    setMaterialSource('all');
    setPhotoFilter('all');
    setSortBy('priority');
  };

  // Customer for cutting slip modal
  const cuttingSlipCustomer = useMemo(() => {
    if (!cuttingSlipOrder) return null;
    const found = customers.find(
      (c) =>
        c &&
        (c.id === cuttingSlipOrder.customerId ||
          (c.fullName &&
            cuttingSlipOrder.customerName &&
            c.fullName.toLowerCase() === cuttingSlipOrder.customerName.toLowerCase()))
    );
    if (found) return found;

    const synth: Customer = {
      id: cuttingSlipOrder.customerId || 'synth-cust',
      shopId: cuttingSlipOrder.shopId,
      fullName: cuttingSlipOrder.customerName || 'Walk-in Client',
      whatsappNumber: '+2348030000000',
      gender: 'male',
      createdAt: new Date().toISOString(),
      measurements: cuttingSlipOrder.measurements,
    };
    return synth;
  }, [customers, cuttingSlipOrder]);

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push(ROUTES.dashboard);
    }
  };

  return (
    <PageLayout
      header={
        <div className={styles.mobileHeader}>
          <TopBar
            title="Cutting Table"
            subtitle="Client fabrics, cutting slips, and shears queue"
            showBack
            onBack={handleBack}
            rightAction={<NotificationBell />}
          />
        </div>
      }
    >
      {/* ═══════════════════════════════════════════════════════
          MOBILE LAYOUT (< 1024px) — 100% Untouched
      ═══════════════════════════════════════════════════════ */}
      <div className={styles.mobileOnly}>
        {/* 1. Workshop Search Bar */}
        <div className={styles.searchWrap}>
          <Symbol name="search" size={18} className={styles.searchIcon} />
          <input
            id="fabric-search"
            type="search"
            className={styles.searchInput}
            placeholder="Search client, style, cutting notes, or #ref…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoComplete="off"
          />
          {search && (
            <button
              type="button"
              className={styles.clearBtn}
              onClick={() => setSearch('')}
              aria-label="Clear search"
            >
              <Symbol name="close" size={16} />
            </button>
          )}
        </div>

        {/* 2. Segmented Control */}
        <div className={styles.stageSegmentedWrap} role="tablist" aria-label="Cutting Table Stages">
          <div className={styles.stageSegmentedControl}>
            <button
              type="button"
              role="tab"
              aria-selected={stageFilter === 'uncut'}
              className={`${styles.stageSegmentBtn} ${stageFilter === 'uncut' ? styles.stageSegmentActive : ''}`}
              onClick={() => setStageFilter('uncut')}
            >
              <span>Waiting to Cut</span>
              <span className={styles.stageSegmentCount}>{uncutCount}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={stageFilter === 'cutting'}
              className={`${styles.stageSegmentBtn} ${stageFilter === 'cutting' ? styles.stageSegmentActive : ''}`}
              onClick={() => setStageFilter('cutting')}
            >
              <span>Cutting</span>
              <span className={styles.stageSegmentCount}>{cuttingCount}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={stageFilter === 'sewing'}
              className={`${styles.stageSegmentBtn} ${stageFilter === 'sewing' ? styles.stageSegmentActive : ''}`}
              onClick={() => setStageFilter('sewing')}
            >
              <span>Sewing</span>
              <span className={styles.stageSegmentCount}>{sewingCount}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={stageFilter === 'urgent'}
              className={`${styles.stageSegmentBtn} ${stageFilter === 'urgent' ? styles.stageSegmentActive : ''}`}
              onClick={() => setStageFilter('urgent')}
            >
              <span>Rush</span>
              <span
                className={`${styles.stageSegmentCount} ${priorityCount > 0 ? styles.stageSegmentCountUrgent : ''}`}
              >
                {priorityCount}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={stageFilter === 'all'}
              className={`${styles.stageSegmentBtn} ${stageFilter === 'all' ? styles.stageSegmentActive : ''}`}
              onClick={() => setStageFilter('all')}
            >
              <span>All</span>
              <span className={styles.stageSegmentCount}>{allCount}</span>
            </button>
          </div>
        </div>

        {/* 3. Loading skeleton */}
        {!isLoaded && (
          <div className={styles.grid}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className={styles.skeletonCard}>
                <Skeleton width="100%" height={200} borderRadius={14} />
                <Skeleton width="70%" height={14} borderRadius={4} />
                <Skeleton width="50%" height={12} borderRadius={4} />
              </div>
            ))}
          </div>
        )}

        {/* 4. Swatches Grid */}
        {isLoaded && (
          <>
            {mobileFiltered.length > 0 ? (
              <div className={styles.grid}>
                {mobileFiltered.map((order) => (
                  <FabricCard
                    key={order.id}
                    order={order}
                    onClick={() => router.push(`${ROUTES.productionOrder(order)}?from=fabrics`)}
                    onOpenSlip={(o) => setCuttingSlipOrder(o)}
                  />
                ))}
              </div>
            ) : (
              <div style={{ marginTop: 24 }}>
                <EmptyState
                  icon={<Symbol name="texture" size={32} />}
                  title={
                    search
                      ? 'No fabrics match your search'
                      : stageFilter === 'uncut'
                        ? 'All documented fabrics have been cut'
                        : stageFilter === 'cutting'
                          ? 'No fabrics currently on the shears'
                          : stageFilter === 'sewing'
                            ? 'No cut fabrics currently in sewing'
                            : stageFilter === 'urgent'
                              ? 'No rush fabric orders pending'
                              : 'Cutting table is clear'
                  }
                  description={
                    search
                      ? `No materials found matching "${search}". Try searching by customer name, style, or order reference.`
                      : stageFilter === 'uncut'
                        ? 'No uncut fabrics currently waiting on the table. Switch to "Cutting" or "Sewing" to view active garments in production.'
                        : stageFilter === 'cutting'
                          ? 'Select an order from "Waiting to Cut" to begin cutting cloth on the workshop table.'
                          : stageFilter === 'sewing'
                            ? 'Cut pieces are passed directly to the sewing machine.'
                            : stageFilter === 'urgent'
                              ? 'No rush or high-priority fabric orders are in queue.'
                              : 'Documented fabric swatches and workshop garments will appear here.'
                  }
                  action={
                    search
                      ? { label: 'Clear Search', onClick: () => setSearch('') }
                      : stageFilter === 'uncut' && cuttingCount > 0
                        ? {
                            label: 'View Cutting Queue',
                            onClick: () => setStageFilter('cutting'),
                          }
                        : stageFilter !== 'all' && allCount > 0
                          ? {
                              label: 'View All Orders',
                              onClick: () => setStageFilter('all'),
                            }
                          : {
                              label: 'Create New Order',
                              onClick: () => router.push(ROUTES.orderNew),
                            }
                  }
                />
              </div>
            )}
          </>
        )}
      </div>

      {/* ═══════════════════════════════════════════════════════
          DESKTOP LAYOUT (>= 1024px) — Master-Detail Cutting Bench
      ═══════════════════════════════════════════════════════ */}
      <div className={styles.desktopWorkspace}>
        {/* 1. Executive Header Band */}
        <header className={styles.desktopHeader}>
          <div className={styles.desktopTitleGroup}>
            <h1 className={styles.desktopTitle}>Cutting Table</h1>
            <p className={styles.desktopSubtitle}>
              Client fabrics, cutting slips, measurements, and shears queue
            </p>
          </div>

          <div className={styles.desktopHeaderRight}>
            <div className={styles.kpiStrip} aria-label="Cutting table summary">
              <button
                type="button"
                className={`${styles.kpiPill} ${stageFilter === 'uncut' && photoFilter === 'all' ? styles.kpiPillActive : ''}`}
                onClick={() => {
                  setStageFilter('uncut');
                  setPhotoFilter('all');
                }}
              >
                <span className={styles.kpiDotUncut} />
                <span className={styles.kpiLabel}>Waiting</span>
                <strong className={styles.kpiNum}>{uncutCount}</strong>
              </button>

              <button
                type="button"
                className={`${styles.kpiPill} ${stageFilter === 'cutting' && photoFilter === 'all' ? styles.kpiPillActive : ''}`}
                onClick={() => {
                  setStageFilter('cutting');
                  setPhotoFilter('all');
                }}
              >
                <span className={styles.kpiDotCutting} />
                <span className={styles.kpiLabel}>On Shears</span>
                <strong className={styles.kpiNum}>{cuttingCount}</strong>
              </button>

              <button
                type="button"
                className={`${styles.kpiPill} ${stageFilter === 'urgent' ? styles.kpiPillActive : ''}`}
                onClick={() => {
                  setStageFilter('urgent');
                  setPhotoFilter('all');
                }}
              >
                <span className={styles.kpiDotUrgent} />
                <span className={styles.kpiLabel}>Rush</span>
                <strong className={`${styles.kpiNum} ${priorityCount > 0 ? styles.kpiNumUrgent : ''}`}>
                  {priorityCount}
                </strong>
              </button>

              <button
                type="button"
                className={`${styles.kpiPill} ${photoFilter === 'missing_photo' ? styles.kpiPillActive : ''}`}
                onClick={() => {
                  setStageFilter('all');
                  setPhotoFilter(photoFilter === 'missing_photo' ? 'all' : 'missing_photo');
                }}
              >
                <span className={styles.kpiDotMissing} />
                <span className={styles.kpiLabel}>No Swatch</span>
                <strong className={styles.kpiNum}>{missingPhotoCount}</strong>
              </button>
            </div>

            <button
              type="button"
              className={styles.newOrderBtn}
              onClick={() => router.push(ROUTES.orderNew)}
            >
              <Symbol name="add" size={16} />
              <span>New Order</span>
            </button>
          </div>
        </header>

        {/* 2. Unified Control Bar */}
        <div className={styles.controlBar}>
          <div className={styles.desktopTabs} role="tablist" aria-label="Desktop Cutting Stages">
            {(
              [
                { id: 'uncut', label: 'Waiting to Cut', count: uncutCount },
                { id: 'cutting', label: 'Cutting', count: cuttingCount },
                { id: 'sewing', label: 'Sewing', count: sewingCount },
                { id: 'urgent', label: 'Rush', count: priorityCount, urgent: true },
                { id: 'all', label: 'All Active', count: allCount },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={stageFilter === tab.id}
                className={`${styles.desktopTabBtn} ${stageFilter === tab.id ? styles.desktopTabActive : ''}`}
                onClick={() => setStageFilter(tab.id)}
              >
                <span>{tab.label}</span>
                <span
                  className={`${styles.desktopTabCount} ${'urgent' in tab && tab.urgent && tab.count > 0 ? styles.desktopTabCountUrgent : ''}`}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          <div className={styles.controlFilters}>
            <div className={styles.desktopSearchWrap}>
              <Symbol name="search" size={15} className={styles.searchIcon} />
              <input
                id="desktop-fabric-search"
                type="search"
                className={styles.desktopSearchInput}
                placeholder="Search client, style, tailor, #ref…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoComplete="off"
              />
              {search && (
                <button
                  type="button"
                  className={styles.clearBtn}
                  onClick={() => setSearch('')}
                  aria-label="Clear desktop search"
                >
                  <Symbol name="close" size={14} />
                </button>
              )}
            </div>

            <select
              aria-label="Filter by cloth source"
              className={styles.filterSelect}
              value={materialSource}
              onChange={(e) => setMaterialSource(e.target.value as FabricMaterialSourceFilter)}
            >
              <option value="all">All Cloth</option>
              <option value="customer">Client Cloth</option>
              <option value="shop">Shop Material</option>
            </select>

            <select
              aria-label="Filter by swatch photo"
              className={styles.filterSelect}
              value={photoFilter}
              onChange={(e) => setPhotoFilter(e.target.value as FabricPhotoFilter)}
            >
              <option value="all">All Photos</option>
              <option value="with_photo">With Swatch</option>
              <option value="missing_photo">Missing Swatch</option>
            </select>

            <select
              aria-label="Sort fabric queue"
              className={styles.filterSelect}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as FabricSortOption)}
            >
              <option value="priority">Priority &amp; Due</option>
              <option value="due_date">Soonest Due</option>
              <option value="newest">Newest Intake</option>
            </select>

            <div className={styles.viewToggle} role="group" aria-label="Queue layout view">
              <button
                type="button"
                className={`${styles.viewToggleBtn} ${viewMode === 'grid' ? styles.viewToggleActive : ''}`}
                onClick={() => handleSetViewMode('grid')}
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
                title="Grid view"
              >
                <Symbol name="grid_view" size={16} />
              </button>
              <button
                type="button"
                className={`${styles.viewToggleBtn} ${viewMode === 'list' ? styles.viewToggleActive : ''}`}
                onClick={() => handleSetViewMode('list')}
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
                title="List view"
              >
                <Symbol name="view_list" size={16} />
              </button>
            </div>
          </div>
        </div>

        {/* 3. Master-Detail Split Workspace */}
        {!isLoaded ? (
          <div className={styles.splitGrid}>
            <div className={styles.desktopCardGrid}>
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className={styles.skeletonCard}>
                  <Skeleton width="100%" height={170} borderRadius={12} />
                  <Skeleton width="72%" height={14} borderRadius={4} />
                  <Skeleton width="48%" height={12} borderRadius={4} />
                </div>
              ))}
            </div>
            <div className={styles.inspectorSkeleton}>
              <Skeleton width="100%" height={40} borderRadius={10} />
              <Skeleton width="100%" height={210} borderRadius={12} />
              <Skeleton width="65%" height={18} borderRadius={6} />
              <Skeleton width="100%" height={90} borderRadius={10} />
              <Skeleton width="100%" height={42} borderRadius={10} />
            </div>
          </div>
        ) : (
          <div className={styles.splitGrid}>
            {/* Left Queue Pane */}
            <div className={styles.queuePane}>
              {desktopFiltered.length > 0 ? (
                viewMode === 'grid' ? (
                  <div className={styles.desktopCardGrid}>
                    {desktopFiltered.map((order) => (
                      <FabricCard
                        key={order.id}
                        order={order}
                        isSelected={activeInspectorOrder?.id === order.id}
                        onClick={() => setSelectedOrderId(order.id)}
                        onOpenSlip={(o) => setCuttingSlipOrder(o)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className={styles.listTableWrap} role="list" aria-label="Fabric cutting queue list">
                    {desktopFiltered.map((order) => {
                      const isSelected = activeInspectorOrder?.id === order.id;
                      const thumb = order.images?.[0]?.url ?? null;
                      const yardage = extractYardage(order.orderDetails);
                      const overdue = isOrderOverdue(order);
                      const orderTag = `#${(order.id || '').slice(0, 4).toUpperCase()}`;
                      return (
                        <div
                          key={order.id}
                          role="button"
                          tabIndex={0}
                          className={`${styles.listRow} ${isSelected ? styles.listRowSelected : ''}`}
                          onClick={() => setSelectedOrderId(order.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedOrderId(order.id);
                            }
                          }}
                          aria-pressed={isSelected}
                        >
                          <div className={styles.listThumb}>
                            {thumb ? (
                              <Image
                                src={thumb}
                                alt={`Swatch for ${order.customerName || 'client'}`}
                                fill
                                sizes="52px"
                                className={styles.listThumbImg}
                                unoptimized
                              />
                            ) : (
                              <Symbol name="texture" size={18} className={styles.listThumbEmpty} />
                            )}
                          </div>

                          <div className={styles.listMain}>
                            <div className={styles.listTopLine}>
                              <span className={styles.listRef}>{orderTag}</span>
                              <span className={styles.listClient}>
                                {order.customerName || 'Walk-in Client'}
                              </span>
                              {(order.priority === 'rush' || order.priority === 'urgent') && (
                                <span
                                  className={`${styles.listPriority} ${order.priority === 'rush' ? styles.listPriorityRush : styles.listPriorityUrgent}`}
                                >
                                  {order.priority === 'rush' ? 'Rush' : 'Urgent'}
                                </span>
                              )}
                            </div>
                            <div className={styles.listSubLine}>
                              <span>{order.styleName || 'Bespoke Garment'}</span>
                              {yardage && <span>· {yardage}</span>}
                              {order.materialSuppliedBy === 'customer' && (
                                <span className={styles.listClothPill}>Client Cloth</span>
                              )}
                              {order.materialSuppliedBy === 'shop' && (
                                <span className={styles.listClothPill}>Shop Material</span>
                              )}
                            </div>
                          </div>

                          <div className={styles.listMetaCol}>
                            <span className={styles.listStatus}>
                              {STATUS_LABELS[order.status] || order.status}
                            </span>
                            <span className={styles.listTailor}>
                              {order.assignedToName || 'Unassigned'}
                            </span>
                          </div>

                          <div className={styles.listDueCol}>
                            {order.dueDate ? (
                              <span className={`${styles.listDue} ${overdue ? styles.listDueOverdue : ''}`}>
                                {formatShortDate(order.dueDate)}
                              </span>
                            ) : (
                              <span className={styles.listDue}>No date</span>
                            )}
                          </div>

                          <button
                            type="button"
                            className={styles.listSlipBtn}
                            onClick={(e) => {
                              e.stopPropagation();
                              setCuttingSlipOrder(order);
                            }}
                            title="Open workshop cutting slip"
                          >
                            <Symbol name="straighten" size={13} />
                            <span>Slip</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : (
                <div className={styles.desktopEmptyWrap}>
                  <EmptyState
                    icon={<Symbol name="texture" size={32} />}
                    title={
                      hasDesktopExtraFilters
                        ? 'No fabrics match your filters'
                        : stageFilter === 'uncut'
                          ? 'All documented fabrics have been cut'
                          : stageFilter === 'cutting'
                            ? 'No fabrics currently on the shears'
                            : stageFilter === 'sewing'
                              ? 'No cut fabrics currently in sewing'
                              : stageFilter === 'urgent'
                                ? 'No rush fabric orders pending'
                                : 'Cutting table is clear'
                    }
                    description={
                      hasDesktopExtraFilters
                        ? 'Try clearing your search, cloth source, or swatch photo filter to see more bundles.'
                        : stageFilter === 'uncut'
                          ? 'Switch to "Cutting" or "All Active" to review bundles already in progress.'
                          : 'Documented fabric swatches and workshop orders will appear here.'
                    }
                    action={
                      hasDesktopExtraFilters
                        ? { label: 'Reset All Filters', onClick: resetDesktopFilters }
                        : stageFilter === 'uncut' && cuttingCount > 0
                          ? { label: 'View Cutting Queue', onClick: () => setStageFilter('cutting') }
                          : stageFilter !== 'all' && allCount > 0
                            ? { label: 'View All Active', onClick: () => setStageFilter('all') }
                            : { label: 'Create New Order', onClick: () => router.push(ROUTES.orderNew) }
                    }
                  />
                </div>
              )}
            </div>

            {/* Right Sticky Cutting Bench Inspector */}
            <CuttingBenchInspector
              order={activeInspectorOrder}
              currentIndex={activeInspectorIndex}
              totalCount={desktopFiltered.length}
              onPrev={handleInspectorPrev}
              onNext={handleInspectorNext}
              onOpenCuttingSlip={(o) => setCuttingSlipOrder(o)}
            />
          </div>
        )}
      </div>

      {/* Mobile Detail sheet */}
      <FabricDetailSheet
        order={sheetOrder}
        isOpen={sheetOrder !== null}
        onClose={() => setSheetOrder(null)}
        onOpenCuttingSlip={(order) => setCuttingSlipOrder(order)}
      />

      {/* Shared Cutting Slip Modal */}
      <CuttingSlipModal
        isOpen={cuttingSlipOrder !== null}
        onClose={() => setCuttingSlipOrder(null)}
        order={cuttingSlipOrder}
        customer={cuttingSlipCustomer}
      />
    </PageLayout>
  );
}
