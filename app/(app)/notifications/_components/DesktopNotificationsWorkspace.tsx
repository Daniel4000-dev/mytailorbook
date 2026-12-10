'use client';

import { useMemo, useState, useEffect } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import Symbol from '@/components/ui/Symbol/Symbol';
import { getInitials } from '@/lib/formatters';
import { ROUTES } from '@/lib/routes';
import type { NotificationItem, NotificationCategory } from '@/lib/hooks/useNotifications';
import styles from './DesktopNotificationsWorkspace.module.css';

export type DesktopNotifFilterTab = 'all' | 'unread' | NotificationCategory;

const GROUP_ORDER = ['Today', 'Yesterday', 'This Week', 'Earlier'] as const;

function formatRelativeTime(timestamp: string): string {
  const date = new Date(timestamp);
  if (isNaN(date.getTime())) return '';
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) {
    if (now.toDateString() === date.toDateString()) {
      return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }
    return `${diffHours}h ago`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (yesterday.toDateString() === date.toDateString()) {
    return `Yesterday, ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  }
  if (diffMs < 7 * 24 * 60 * 60 * 1000) {
    return date.toLocaleDateString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatFullDate(timestamp: string): string {
  const date = new Date(timestamp);
  if (isNaN(date.getTime())) return 'Recent update';
  return date.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getGroupLabel(timestamp: string): (typeof GROUP_ORDER)[number] {
  const date = new Date(timestamp);
  if (isNaN(date.getTime())) return 'Earlier';
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86_400_000;
  const weekStart = todayStart - 6 * 86_400_000;
  const time = date.getTime();
  if (time >= todayStart) return 'Today';
  if (time >= yesterdayStart) return 'Yesterday';
  if (time >= weekStart) return 'This Week';
  return 'Earlier';
}

function getCategoryMeta(category: NotificationCategory, tone?: string) {
  if (tone === 'alert') {
    return { label: 'Alert', icon: 'warning', toneClass: styles.toneAlert };
  }
  switch (category) {
    case 'payments':
      return { label: 'Payment & Billing', icon: 'payments', toneClass: styles.tonePayments };
    case 'production':
      return { label: 'Production', icon: 'straighten', toneClass: styles.toneProduction };
    case 'clients':
      return { label: 'Clients & Lookbook', icon: 'checkroom', toneClass: styles.toneClients };
    case 'system':
    default:
      return { label: 'Announcement', icon: 'info', toneClass: styles.toneSystem };
  }
}

interface DesktopNotificationsWorkspaceProps {
  notifications: NotificationItem[];
  readIds: Set<string>;
  unreadCount: number;
  initialSelectedId?: string | null;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}

export default function DesktopNotificationsWorkspace({
  notifications,
  readIds,
  unreadCount,
  initialSelectedId = null,
  onMarkRead,
  onMarkAllRead,
}: DesktopNotificationsWorkspaceProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<DesktopNotifFilterTab>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);

  useEffect(() => {
    if (initialSelectedId) {
      setSelectedId(initialSelectedId);
    }
  }, [initialSelectedId]);

  const categoryCounts = useMemo(() => {
    const counts = {
      all: notifications.length,
      unread: unreadCount,
      production: 0,
      clients: 0,
      payments: 0,
      system: 0,
    };
    notifications.forEach((n) => {
      if (n.category === 'production') counts.production += 1;
      else if (n.category === 'clients') counts.clients += 1;
      else if (n.category === 'payments') counts.payments += 1;
      else counts.system += 1;
    });
    return counts;
  }, [notifications, unreadCount]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notifications.filter((n) => {
      if (activeTab === 'unread') {
        if (readIds.has(n.id) || n.readAt) return false;
      } else if (activeTab !== 'all' && n.category !== activeTab) {
        return false;
      }

      if (q) {
        const matchTitle = (n.title || '').toLowerCase().includes(q);
        const matchSub = (n.subtitle || '').toLowerCase().includes(q);
        const matchActor = (n.actorName || '').toLowerCase().includes(q);
        return matchTitle || matchSub || matchActor;
      }
      return true;
    });
  }, [notifications, activeTab, search, readIds]);

  const groups = useMemo(() => {
    const map = new Map<string, NotificationItem[]>();
    filtered.forEach((n) => {
      const label = getGroupLabel(n.timestamp);
      if (!map.has(label)) map.set(label, []);
      map.get(label)!.push(n);
    });
    return GROUP_ORDER.filter((l) => map.has(l)).map((l) => [l, map.get(l)!] as const);
  }, [filtered]);

  const activeIndex = useMemo(() => {
    if (filtered.length === 0) return -1;
    if (selectedId) {
      const idx = filtered.findIndex((n) => n.id === selectedId);
      if (idx !== -1) return idx;
    }
    return 0;
  }, [filtered, selectedId]);

  const activeItem = activeIndex >= 0 ? filtered[activeIndex] : null;

  const handleSelectItem = (item: NotificationItem) => {
    setSelectedId(item.id);
    if (!readIds.has(item.id) && !item.readAt) {
      onMarkRead(item.id);
    }
  };

  const handlePrev = () => {
    if (activeIndex > 0) {
      handleSelectItem(filtered[activeIndex - 1]);
    }
  };

  const handleNext = () => {
    if (activeIndex >= 0 && activeIndex < filtered.length - 1) {
      handleSelectItem(filtered[activeIndex + 1]);
    }
  };

  const handleOpenAction = (item: NotificationItem) => {
    if (item.href) {
      router.push(item.href);
    } else if (item.orderId) {
      router.push(`/production?order=${item.orderId}`);
    }
  };

  const hasFilters = activeTab !== 'all' || Boolean(search.trim());

  return (
    <div className={styles.workspace} aria-label="Desktop Notifications Inbox">
      {/* 1. Executive Header Band */}
      <header className={styles.headerBand}>
        <div className={styles.titleBlock}>
          <h1 className={styles.pageTitle}>Notifications</h1>
          <p className={styles.pageSubtitle}>
            {unreadCount > 0
              ? `${unreadCount} unread update${unreadCount === 1 ? '' : 's'} across your workshop`
              : 'All caught up — every workshop update has been reviewed'}
          </p>
        </div>

        <div className={styles.headerActions}>
          {unreadCount > 0 && (
            <button
              type="button"
              className={styles.markAllBtn}
              onClick={onMarkAllRead}
            >
              <Symbol name="done_all" size={15} />
              <span>Mark All Read</span>
            </button>
          )}
          <button
            type="button"
            className={styles.prefsBtn}
            onClick={() => router.push(ROUTES.settingsAccount)}
          >
            <Symbol name="settings" size={15} />
            <span>Preferences</span>
          </button>
        </div>
      </header>

      {/* 2. Single-Row Control Bar */}
      <div className={styles.controlBar}>
        <div className={styles.tabRow} role="tablist" aria-label="Notification categories">
          {(
            [
              { id: 'all', label: 'All', count: categoryCounts.all },
              { id: 'unread', label: 'Unread', count: categoryCounts.unread, highlight: true },
              { id: 'production', label: 'Production', count: categoryCounts.production },
              { id: 'clients', label: 'Clients & Lookbook', count: categoryCounts.clients },
              { id: 'payments', label: 'Payments', count: categoryCounts.payments },
              { id: 'system', label: 'Announcements', count: categoryCounts.system },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              className={`${styles.tabBtn} ${activeTab === t.id ? styles.tabBtnActive : ''}`}
              onClick={() => setActiveTab(t.id)}
            >
              <span>{t.label}</span>
              {t.count > 0 && (
                <span
                  className={`${styles.tabCount} ${'highlight' in t && t.highlight ? styles.tabCountUnread : ''}`}
                >
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className={styles.searchWrap}>
          <Symbol name="search" size={15} className={styles.searchIcon} />
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Search order, client, or update…"
            aria-label="Search notifications"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoComplete="off"
          />
          {search && (
            <button
              type="button"
              className={styles.clearBtn}
              onClick={() => setSearch('')}
              aria-label="Clear notification search"
            >
              <Symbol name="close" size={13} />
            </button>
          )}
        </div>
      </div>

      {/* 3. 2-Pane Split Inbox (Chronological Feed + Sticky Reader) */}
      <div className={styles.splitGrid}>
        {/* Left Feed */}
        <div className={styles.feedColumn}>
          {groups.length === 0 ? (
            <div className={styles.emptyCard}>
              <div className={styles.emptyIconCircle}>
                <Symbol
                  name={
                    activeTab === 'unread'
                      ? 'check_circle'
                      : search.trim()
                        ? 'search'
                        : 'notifications'
                  }
                  size={28}
                />
              </div>
              <h3 className={styles.emptyTitle}>
                {activeTab === 'unread'
                  ? "You're All Caught Up"
                  : search.trim()
                    ? 'No Matching Notifications'
                    : 'No Notifications Yet'}
              </h3>
              <p className={styles.emptyDesc}>
                {activeTab === 'unread'
                  ? 'All order milestones, fitting alerts, and payment updates have been reviewed.'
                  : search.trim()
                    ? `No updates found matching "${search}".`
                    : 'When clients approve designs, cutters advance garments, or payments arrive, updates will appear here.'}
              </p>
              {hasFilters && (
                <button
                  type="button"
                  className={styles.resetFilterBtn}
                  onClick={() => {
                    setActiveTab('all');
                    setSearch('');
                  }}
                >
                  Show All Notifications
                </button>
              )}
            </div>
          ) : (
            <div className={styles.groupsList}>
              {groups.map(([groupLabel, items]) => (
                <section key={groupLabel} className={styles.groupBlock}>
                  <div className={styles.groupHeader}>
                    <span>{groupLabel}</span>
                    <span className={styles.groupCount}>{items.length}</span>
                  </div>
                  <div className={styles.feedCard} role="list">
                    {items.map((item) => {
                      const isUnread = !readIds.has(item.id) && !item.readAt;
                      const isSelected = activeItem?.id === item.id;
                      const meta = getCategoryMeta(item.category, item.tone);

                      return (
                        <div
                          key={item.id}
                          role="button"
                          tabIndex={0}
                          className={`${styles.feedRow} ${isSelected ? styles.feedRowSelected : ''} ${isUnread ? styles.feedRowUnread : ''}`}
                          onClick={() => handleSelectItem(item)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleSelectItem(item);
                            }
                          }}
                          aria-pressed={isSelected}
                        >
                          <div className={`${styles.rowIconBox} ${meta.toneClass}`}>
                            <Symbol name={meta.icon} size={16} />
                          </div>

                          <div className={styles.rowBody}>
                            <div className={styles.rowTopLine}>
                              <span className={styles.rowTitle}>
                                {item.title || 'Workshop Update'}
                              </span>
                              <span className={styles.rowTime}>
                                {formatRelativeTime(item.timestamp)}
                              </span>
                            </div>
                            {item.subtitle && (
                              <p className={styles.rowSubtitle}>{item.subtitle}</p>
                            )}
                            <div className={styles.rowMetaLine}>
                              <span>{item.actorName || 'MyStitchBook'}</span>
                              <span>·</span>
                              <span>{meta.label}</span>
                            </div>
                          </div>

                          {isUnread && <span className={styles.unreadDot} title="Unread" />}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>

        {/* Right Sticky Reader & Action Pane */}
        <aside className={styles.readerPane} aria-label="Notification Reader">
          {!activeItem ? (
            <div className={styles.emptyReader}>
              <div className={styles.emptyIconCircle}>
                <Symbol name="notifications" size={26} />
              </div>
              <h3 className={styles.emptyTitle}>Inbox Ready</h3>
              <p className={styles.emptyDesc}>
                Select any notification on the left to read the full update and jump straight to the related order or client.
              </p>
            </div>
          ) : (
            (() => {
              const meta = getCategoryMeta(activeItem.category, activeItem.tone);
              const isUnread = !readIds.has(activeItem.id) && !activeItem.readAt;
              const actor = activeItem.actorName || 'MyStitchBook';
              const hasAction = Boolean(activeItem.href || activeItem.orderId);
              const actionText =
                activeItem.actionLabel ||
                (activeItem.orderId ? 'View Order in Workshop' : 'Open Details');

              return (
                <>
                  <div className={styles.readerHeader}>
                    <div className={styles.readerHeaderLeft}>
                      <span className={`${styles.categoryPill} ${meta.toneClass}`}>
                        <Symbol name={meta.icon} size={13} />
                        <span>{meta.label}</span>
                      </span>
                      <span className={styles.readPill}>
                        <span className={isUnread ? styles.unreadDotSmall : styles.readDotSmall} />
                        <span>{isUnread ? 'New' : 'Read'}</span>
                      </span>
                    </div>

                    <div className={styles.stepper} aria-label="Inbox navigation">
                      <span className={styles.stepperCount}>
                        {activeIndex + 1} of {filtered.length}
                      </span>
                      <button
                        type="button"
                        className={styles.stepperBtn}
                        onClick={handlePrev}
                        disabled={activeIndex <= 0}
                        aria-label="Previous notification"
                      >
                        <Symbol name="chevron_left" size={16} />
                      </button>
                      <button
                        type="button"
                        className={styles.stepperBtn}
                        onClick={handleNext}
                        disabled={activeIndex < 0 || activeIndex >= filtered.length - 1}
                        aria-label="Next notification"
                      >
                        <Symbol name="chevron_right" size={16} />
                      </button>
                    </div>
                  </div>

                  <div className={styles.readerScroll}>
                    <h2 className={styles.readerTitle}>
                      {activeItem.title || 'Workshop Update'}
                    </h2>

                    <div className={styles.senderCard}>
                      <div className={styles.senderAvatar}>
                        {activeItem.actorAvatarUrl ? (
                          <Image
                            src={activeItem.actorAvatarUrl}
                            alt={actor}
                            width={36}
                            height={36}
                            className={styles.avatarImg}
                            unoptimized
                          />
                        ) : (
                          <span>{getInitials(actor)}</span>
                        )}
                      </div>
                      <div className={styles.senderMeta}>
                        <span className={styles.senderName}>{actor}</span>
                        <span className={styles.senderTime}>
                          {formatFullDate(activeItem.timestamp)}
                        </span>
                      </div>
                    </div>

                    <div className={styles.messageBodyCard}>
                      <p className={styles.messageBodyText}>
                        {activeItem.subtitle || 'No additional details attached to this notification.'}
                      </p>
                    </div>

                    {activeItem.orderId && (
                      <div className={styles.orderRefRow}>
                        <Symbol name="assignment" size={14} />
                        <span>Order Ref: #{activeItem.orderId.slice(0, 8).toUpperCase()}</span>
                      </div>
                    )}
                  </div>

                  {hasAction && (
                    <div className={styles.readerFooter}>
                      <button
                        type="button"
                        className={styles.primaryActionBtn}
                        onClick={() => handleOpenAction(activeItem)}
                      >
                        <span>{actionText}</span>
                        <Symbol name="chevron_right" size={16} />
                      </button>
                    </div>
                  )}
                </>
              );
            })()
          )}
        </aside>
      </div>
    </div>
  );
}
