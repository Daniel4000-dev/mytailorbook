'use client';

import { useState, useMemo, useEffect } from 'react';
import Symbol from '@/components/ui/Symbol/Symbol';
import AgendaCard from './AgendaCard';
import type { CalendarEvent, Customer, Order } from '@/lib/types';
import styles from './DesktopCalendarWorkspace.module.css';

const DAYS_OF_WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DESKTOP_VIEW_KEY = 'msb_calendar_desktop_view';

export type DesktopCalendarView = 'month' | 'week' | 'agenda';
export type CalendarCraftFilter = 'all' | 'fitting' | 'dispatch' | 'tasks';

function parseLocalDate(dateStr: string): Date {
  if (!dateStr || typeof dateStr !== 'string') return new Date();
  const base = dateStr.split('T')[0];
  const d = new Date(`${base}T00:00:00`);
  return isNaN(d.getTime()) ? new Date() : d;
}

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isMatchingCraft(e: CalendarEvent, filter: CalendarCraftFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'fitting') return e.type === 'fitting';
  if (filter === 'dispatch') return e.type === 'dispatch' || e.id.startsWith('order-deadline-');
  if (filter === 'tasks') {
    return e.type !== 'fitting' && !e.id.startsWith('order-deadline-') && e.type !== 'dispatch';
  }
  return true;
}

interface DesktopCalendarWorkspaceProps {
  currentDate: Date;
  selectedDateStr: string;
  todayStr: string;
  craftFilter: CalendarCraftFilter;
  allEvents: CalendarEvent[];
  monthCounts: { all: number; fittings: number; dispatches: number; tasks: number };
  customers: Customer[];
  orders?: Order[];
  canContactClient: boolean;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onJumpToToday: () => void;
  onSelectDate: (dateStr: string) => void;
  onSetCraftFilter: (filter: CalendarCraftFilter) => void;
  onOpenAddEvent: (dateStr?: string) => void;
  onToggleEventStatus: (evt: CalendarEvent) => void;
  onOpenVerdict: (evt: CalendarEvent) => void;
  onWhatsAppReminder: (evt: CalendarEvent) => void;
  onNavigateWeek?: (targetDate: Date) => void;
}

export default function DesktopCalendarWorkspace({
  currentDate,
  selectedDateStr,
  todayStr,
  craftFilter,
  allEvents,
  monthCounts,
  customers,
  orders = [],
  canContactClient,
  onPrevMonth,
  onNextMonth,
  onJumpToToday,
  onSelectDate,
  onSetCraftFilter,
  onOpenAddEvent,
  onToggleEventStatus,
  onOpenVerdict,
  onWhatsAppReminder,
  onNavigateWeek,
}: DesktopCalendarWorkspaceProps) {
  const [desktopView, setDesktopView] = useState<DesktopCalendarView>('month');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(DESKTOP_VIEW_KEY);
      if (saved === 'month' || saved === 'week' || saved === 'agenda') {
        setDesktopView(saved);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleViewChange = (view: DesktopCalendarView) => {
    setDesktopView(view);
    try {
      window.localStorage.setItem(DESKTOP_VIEW_KEY, view);
    } catch {
      // Ignore storage errors
    }
  };

  const customerMap = useMemo(() => {
    const map = new Map<string, Customer>();
    customers.forEach((c) => {
      if (c?.id) map.set(c.id, c);
    });
    return map;
  }, [customers]);

  const orderCustomerIdMap = useMemo(() => {
    const map = new Map<string, string>();
    orders.forEach((o) => {
      if (o?.id && o.customerId) map.set(o.id, o.customerId);
    });
    return map;
  }, [orders]);

  const resolveCustomer = (evt: CalendarEvent): Customer | null => {
    if (evt.relatedCustomerId) {
      const direct = customerMap.get(evt.relatedCustomerId);
      if (direct) return direct;
    }
    if (evt.relatedOrderId) {
      const custId = orderCustomerIdMap.get(evt.relatedOrderId);
      if (custId) return customerMap.get(custId) || null;
    }
    return null;
  };

  // Upgrade 1: Instant Client / Event Search filter
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredEvents = useMemo(() => {
    return allEvents.filter((evt) => {
      if (!isMatchingCraft(evt, craftFilter)) return false;
      if (!normalizedSearch) return true;
      const customer = evt.relatedCustomerId ? customerMap.get(evt.relatedCustomerId) : undefined;
      const inTitle = (evt.title || '').toLowerCase().includes(normalizedSearch);
      const inDesc = (evt.description || '').toLowerCase().includes(normalizedSearch);
      const inClient = (customer?.fullName || '').toLowerCase().includes(normalizedSearch);
      return inTitle || inDesc || inClient;
    });
  }, [allEvents, craftFilter, normalizedSearch, customerMap]);

  // Today KPI stats
  const todayStats = useMemo(() => {
    const todayItems = allEvents.filter((e) => e.date === todayStr);
    const fittingsToday = todayItems.filter((e) => e.type === 'fitting').length;
    const deliveriesToday = todayItems.filter(
      (e) => e.type === 'dispatch' || e.id.startsWith('order-deadline-')
    ).length;
    return { fittingsToday, deliveriesToday };
  }, [allEvents, todayStr]);

  // Selected day events & Upgrade 3 Pending/Done counter
  const selectedDayEvents = useMemo(() => {
    return filteredEvents
      .filter((e) => e.date === selectedDateStr)
      .sort((a, b) => (a.startTime || '99:99').localeCompare(b.startTime || '99:99'));
  }, [filteredEvents, selectedDateStr]);

  const selectedDayStats = useMemo(() => {
    const completed = selectedDayEvents.filter((e) => e.status === 'completed').length;
    const overdue = selectedDayEvents.filter(
      (e) => e.status !== 'completed' && Boolean(e.date) && e.date < todayStr
    ).length;
    const pending = selectedDayEvents.length - completed;
    return { pending, completed, overdue };
  }, [selectedDayEvents, todayStr]);

  // Upcoming next 3 pending items after selected date (keeps right inspector always useful)
  const comingUpNext = useMemo(() => {
    return allEvents
      .filter((e) => e.date > selectedDateStr && e.status !== 'completed' && isMatchingCraft(e, craftFilter))
      .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime || '99:99').localeCompare(b.startTime || '99:99'))
      .slice(0, 3);
  }, [allEvents, selectedDateStr, craftFilter]);

  // Month grid math
  const currentYear = currentDate.getFullYear();
  const currentMonth = currentDate.getMonth();
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const firstDayOfMonth = new Date(currentYear, currentMonth, 1).getDay();
  const monthName = currentDate.toLocaleString('default', { month: 'long' });

  // Week view days (Sunday–Saturday of the week containing selectedDateStr)
  const weekDays = useMemo(() => {
    const anchor = parseLocalDate(selectedDateStr);
    const startOfWeek = new Date(anchor);
    startOfWeek.setDate(anchor.getDate() - anchor.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      const dateStr = toDateStr(d);
      const dayEvents = filteredEvents
        .filter((e) => e.date === dateStr)
        .sort((a, b) => (a.startTime || '99:99').localeCompare(b.startTime || '99:99'));
      return {
        date: d,
        dateStr,
        dayLabel: DAYS_OF_WEEK[d.getDay()],
        dayNum: d.getDate(),
        isToday: dateStr === todayStr,
        isSelected: dateStr === selectedDateStr,
        events: dayEvents,
      };
    });
  }, [selectedDateStr, filteredEvents, todayStr]);

  // 7-day Agenda feed (Today through +6 days)
  const sevenDayAgenda = useMemo(() => {
    const start = parseLocalDate(todayStr);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const dateStr = toDateStr(d);
      const dayEvents = filteredEvents
        .filter((e) => e.date === dateStr)
        .sort((a, b) => (a.startTime || '99:99').localeCompare(b.startTime || '99:99'));
      const label =
        i === 0
          ? 'Today'
          : i === 1
            ? 'Tomorrow'
            : d.toLocaleDateString('default', { weekday: 'long' });
      return { date: d, dateStr, label, events: dayEvents };
    });
  }, [todayStr, filteredEvents]);

  const handlePrevPeriod = () => {
    if (desktopView === 'week') {
      const d = parseLocalDate(selectedDateStr);
      d.setDate(d.getDate() - 7);
      const nextStr = toDateStr(d);
      onSelectDate(nextStr);
      onNavigateWeek?.(d);
    } else {
      onPrevMonth();
    }
  };

  const handleNextPeriod = () => {
    if (desktopView === 'week') {
      const d = parseLocalDate(selectedDateStr);
      d.setDate(d.getDate() + 7);
      const nextStr = toDateStr(d);
      onSelectDate(nextStr);
      onNavigateWeek?.(d);
    } else {
      onNextMonth();
    }
  };

  const periodHeading = useMemo(() => {
    if (desktopView === 'week' && weekDays.length === 7) {
      const first = weekDays[0].date;
      const last = weekDays[6].date;
      const firstLabel = first.toLocaleDateString('default', { month: 'short', day: 'numeric' });
      const lastLabel = last.toLocaleDateString('default', {
        month: first.getMonth() === last.getMonth() ? undefined : 'short',
        day: 'numeric',
        year: 'numeric',
      });
      return `${firstLabel} – ${lastLabel}`;
    }
    return `${monthName} ${currentYear}`;
  }, [desktopView, weekDays, monthName, currentYear]);

  const selectedDateFormatted = parseLocalDate(selectedDateStr).toLocaleDateString('default', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  return (
    <div className={styles.workspace} aria-label="Desktop Calendar Command Center">
      {/* 1. Executive Header Band */}
      <header className={styles.headerBand}>
        <div className={styles.titleBlock}>
          <h1 className={styles.pageTitle}>Fittings &amp; Schedule</h1>
          <p className={styles.pageSubtitle}>
            Client try-on sessions, garment delivery deadlines, and daily workshop tasks
          </p>
        </div>

        <div className={styles.headerRight}>
          <div className={styles.kpiStrip} aria-label="Schedule summary">
            <button
              type="button"
              className={`${styles.kpiPill} ${selectedDateStr === todayStr && craftFilter === 'fitting' ? styles.kpiPillActive : ''}`}
              onClick={() => {
                onJumpToToday();
                onSetCraftFilter('fitting');
              }}
            >
              <span className={styles.dotFitting} />
              <span>Today&apos;s Fittings</span>
              <strong>{todayStats.fittingsToday}</strong>
            </button>

            <button
              type="button"
              className={`${styles.kpiPill} ${selectedDateStr === todayStr && craftFilter === 'dispatch' ? styles.kpiPillActive : ''}`}
              onClick={() => {
                onJumpToToday();
                onSetCraftFilter('dispatch');
              }}
            >
              <span className={styles.dotDispatch} />
              <span>Due Today</span>
              <strong>{todayStats.deliveriesToday}</strong>
            </button>

            <button
              type="button"
              className={`${styles.kpiPill} ${craftFilter === 'fitting' && selectedDateStr !== todayStr ? styles.kpiPillActive : ''}`}
              onClick={() => onSetCraftFilter('fitting')}
            >
              <span className={styles.dotMonth} />
              <span>Month Fittings</span>
              <strong>{monthCounts.fittings}</strong>
            </button>

            <button
              type="button"
              className={`${styles.kpiPill} ${craftFilter === 'tasks' ? styles.kpiPillActive : ''}`}
              onClick={() => onSetCraftFilter('tasks')}
            >
              <span className={styles.dotTask} />
              <span>Tasks</span>
              <strong>{monthCounts.tasks}</strong>
            </button>
          </div>

          <button
            type="button"
            className={styles.bookBtn}
            onClick={() => onOpenAddEvent(selectedDateStr)}
          >
            <Symbol name="add" size={16} />
            <span>Book Fitting / Event</span>
          </button>
        </div>
      </header>

      {/* 2. Single-Row Control Bar */}
      <div className={styles.controlBar}>
        <div className={styles.periodNav}>
          <button
            type="button"
            className={styles.iconNavBtn}
            onClick={handlePrevPeriod}
            aria-label={desktopView === 'week' ? 'Previous week' : 'Previous month'}
          >
            <Symbol name="chevron_left" size={18} />
          </button>
          <span className={styles.periodTitle}>{periodHeading}</span>
          <button
            type="button"
            className={styles.iconNavBtn}
            onClick={handleNextPeriod}
            aria-label={desktopView === 'week' ? 'Next week' : 'Next month'}
          >
            <Symbol name="chevron_right" size={18} />
          </button>
          <button type="button" className={styles.todayBtn} onClick={onJumpToToday}>
            Today
          </button>
        </div>

        <div className={styles.filterPills} role="tablist" aria-label="Schedule category filter">
          {(
            [
              { id: 'all', label: 'All', count: monthCounts.all },
              { id: 'fitting', label: 'Fittings', count: monthCounts.fittings },
              { id: 'dispatch', label: 'Deliveries', count: monthCounts.dispatches },
              { id: 'tasks', label: 'Tasks', count: monthCounts.tasks },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={craftFilter === item.id}
              className={`${styles.filterTab} ${craftFilter === item.id ? styles.filterTabActive : ''}`}
              onClick={() => onSetCraftFilter(item.id)}
            >
              <span>{item.label}</span>
              <span className={styles.filterTabCount}>{item.count}</span>
            </button>
          ))}
        </div>

        <div className={styles.controlRight}>
          <div className={styles.searchWrap}>
            <Symbol name="search" size={15} className={styles.searchIcon} />
            <input
              type="search"
              className={styles.searchInput}
              placeholder="Search client or event…"
              aria-label="Search schedule by client or event"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoComplete="off"
            />
            {searchQuery && (
              <button
                type="button"
                className={styles.clearSearchBtn}
                onClick={() => setSearchQuery('')}
                aria-label="Clear schedule search"
              >
                <Symbol name="close" size={13} />
              </button>
            )}
          </div>

          <div className={styles.viewSwitch} role="group" aria-label="Calendar view mode">
            {(
              [
                { id: 'month', label: 'Month' },
                { id: 'week', label: 'Week' },
                { id: 'agenda', label: 'Agenda' },
              ] as const
            ).map((v) => (
              <button
                key={v.id}
                type="button"
                className={`${styles.viewSwitchBtn} ${desktopView === v.id ? styles.viewSwitchActive : ''}`}
                onClick={() => handleViewChange(v.id)}
                aria-pressed={desktopView === v.id}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 3. Main 2-Column Split (Calendar/Week/Agenda + Sticky Right Day Inspector) */}
      <div className={styles.splitGrid}>
        <div className={styles.calendarColumn}>
          {desktopView === 'month' && (
            <div className={styles.monthCard}>
              <div className={styles.weekHeaderRow}>
                {DAYS_OF_WEEK.map((d) => (
                  <div key={d} className={styles.weekHeaderCell}>
                    {d}
                  </div>
                ))}
              </div>

              <div className={styles.monthGrid}>
                {Array.from({ length: firstDayOfMonth }).map((_, idx) => (
                  <div key={`pad-${idx}`} className={styles.emptyCell} />
                ))}

                {Array.from({ length: daysInMonth }, (_, i) => {
                  const day = i + 1;
                  const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                  const isToday = dateStr === todayStr;
                  const isSelected = dateStr === selectedDateStr;
                  const dayEvents = filteredEvents.filter((e) => e.date === dateStr);
                  const totalDayLoad = allEvents.filter((e) => e.date === dateStr).length;
                  const loadTier =
                    totalDayLoad >= 6 ? 'heavy' : totalDayLoad >= 4 ? 'busy' : null;

                  return (
                    <div
                      key={dateStr}
                      role="button"
                      tabIndex={0}
                      className={`${styles.dayCell} ${isToday ? styles.dayCellToday : ''} ${isSelected ? styles.dayCellSelected : ''}`}
                      onClick={() => onSelectDate(dateStr)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectDate(dateStr);
                        }
                      }}
                      aria-label={`Select ${dateStr}, ${dayEvents.length} events`}
                      aria-pressed={isSelected}
                    >
                      <div className={styles.dayCellTop}>
                        <span className={`${styles.dayNum} ${isToday ? styles.dayNumToday : ''}`}>
                          {day}
                        </span>
                        {/* Upgrade 2: Busy-Day Load Indicator */}
                        {loadTier && (
                          <span
                            className={`${styles.loadBadge} ${loadTier === 'heavy' ? styles.loadHeavy : styles.loadBusy}`}
                            title={`${totalDayLoad} scheduled items on this day`}
                          >
                            {totalDayLoad}
                          </span>
                        )}
                      </div>

                      <div className={styles.dayEventsStack}>
                        {dayEvents.slice(0, 3).map((evt) => {
                          const isDeadline =
                            evt.id.startsWith('order-deadline-') || evt.type === 'dispatch';
                          const isFitting = evt.type === 'fitting';
                          return (
                            <div
                              key={evt.id}
                              className={`${styles.eventChip} ${
                                isFitting
                                  ? styles.chipFitting
                                  : isDeadline
                                    ? styles.chipDispatch
                                    : styles.chipTask
                              } ${evt.status === 'completed' ? styles.chipDone : ''}`}
                              title={`${evt.startTime ? `${evt.startTime} · ` : ''}${evt.title}`}
                            >
                              {evt.startTime && (
                                <span className={styles.chipTime}>{evt.startTime}</span>
                              )}
                              <span className={styles.chipTitle}>{evt.title}</span>
                            </div>
                          );
                        })}
                        {dayEvents.length > 3 && (
                          <span className={styles.moreChip}>+{dayEvents.length - 3} more</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {desktopView === 'week' && (
            <div className={styles.weekBoard} aria-label="Weekly schedule view">
              {weekDays.map((col) => {
                const loadTier =
                  col.events.length >= 6 ? 'heavy' : col.events.length >= 4 ? 'busy' : null;
                return (
                  <div
                    key={col.dateStr}
                    className={`${styles.weekCol} ${col.isSelected ? styles.weekColSelected : ''} ${col.isToday ? styles.weekColToday : ''}`}
                    onClick={() => onSelectDate(col.dateStr)}
                  >
                    <div className={styles.weekColHeader}>
                      <div className={styles.weekColTitle}>
                        <span className={styles.weekColDay}>{col.dayLabel}</span>
                        <span className={`${styles.weekColNum} ${col.isToday ? styles.dayNumToday : ''}`}>
                          {col.dayNum}
                        </span>
                      </div>
                      <div className={styles.weekColActions}>
                        {loadTier && (
                          <span
                            className={`${styles.loadBadge} ${loadTier === 'heavy' ? styles.loadHeavy : styles.loadBusy}`}
                          >
                            {col.events.length}
                          </span>
                        )}
                        <button
                          type="button"
                          className={styles.weekAddBtn}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectDate(col.dateStr);
                            onOpenAddEvent(col.dateStr);
                          }}
                          aria-label={`Book on ${col.dateStr}`}
                          title="Book on this day"
                        >
                          <Symbol name="add" size={14} />
                        </button>
                      </div>
                    </div>

                    <div className={styles.weekColBody}>
                      {col.events.length === 0 ? (
                        <span className={styles.weekEmptyText}>Clear</span>
                      ) : (
                        col.events.map((evt) => {
                          const isDeadline =
                            evt.id.startsWith('order-deadline-') || evt.type === 'dispatch';
                          const isFitting = evt.type === 'fitting';
                          const client = evt.relatedCustomerId
                            ? customerMap.get(evt.relatedCustomerId)
                            : undefined;
                          const isPastDue =
                            evt.status !== 'completed' && Boolean(evt.date) && evt.date < todayStr;
                          const categoryLabel = isFitting
                            ? isPastDue
                              ? 'Missed'
                              : 'Fitting'
                            : isDeadline
                              ? isPastDue
                                ? 'Overdue'
                                : 'Delivery'
                              : isPastDue
                                ? 'Overdue'
                                : 'Task';
                          return (
                            <div
                              key={evt.id}
                              className={`${styles.weekEventCard} ${evt.status === 'completed' ? styles.chipDone : ''}`}
                            >
                              <div className={styles.weekEventTopRow}>
                                <span className={styles.weekEventCategory}>
                                  <span
                                    className={`${styles.weekCategoryDot} ${
                                      isFitting
                                        ? styles.dotFitting
                                        : isDeadline
                                          ? styles.dotDispatch
                                          : styles.dotTask
                                    }`}
                                  />
                                  <span>{categoryLabel}</span>
                                </span>
                                <span className={styles.weekEventTime}>
                                  {evt.startTime || 'All day'}
                                </span>
                              </div>
                              <span className={styles.weekEventTitle}>{evt.title}</span>
                              {client?.fullName && (
                                <span className={styles.weekEventClient}>{client.fullName}</span>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {desktopView === 'agenda' && (
            <div className={styles.agendaFeed} aria-label="7-day upcoming agenda">
              {sevenDayAgenda.map((group) => (
                <section key={group.dateStr} className={styles.agendaGroup}>
                  <div className={styles.agendaGroupHeader}>
                    <div className={styles.agendaGroupLeft}>
                      <h3 className={styles.agendaGroupTitle}>{group.label}</h3>
                      <span className={styles.agendaGroupDate}>
                        {group.date.toLocaleDateString('default', {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                    </div>
                    <button
                      type="button"
                      className={styles.agendaAddBtn}
                      onClick={() => {
                        onSelectDate(group.dateStr);
                        onOpenAddEvent(group.dateStr);
                      }}
                    >
                      <Symbol name="add" size={13} />
                      <span>Book</span>
                    </button>
                  </div>

                  {group.events.length === 0 ? (
                    <div className={styles.agendaEmptyRow}>No scheduled items</div>
                  ) : (
                    <div className={styles.agendaCardsList}>
                      {group.events.map((evt) => (
                        <AgendaCard
                          key={evt.id}
                          event={evt}
                          customer={resolveCustomer(evt)}
                          canContactClient={canContactClient}
                          todayStr={todayStr}
                          onToggleStatus={onToggleEventStatus}
                          onOpenVerdict={onOpenVerdict}
                          onWhatsAppReminder={onWhatsAppReminder}
                        />
                      ))}
                    </div>
                  )}
                </section>
              ))}
            </div>
          )}
        </div>

        {/* Sticky Right Day Inspector */}
        <aside className={styles.dayInspector} aria-label="Selected Day Inspector">
          <div className={styles.inspectorHeader}>
            <div className={styles.inspectorTitleBlock}>
              <div className={styles.inspectorDateRow}>
                <h2 className={styles.inspectorDateTitle}>{selectedDateFormatted}</h2>
                {selectedDateStr === todayStr && (
                  <span className={styles.inspectorTodayPill}>Today</span>
                )}
              </div>
              {/* Upgrade 3: Pending / Done / Overdue Day Action Counter */}
              <span className={styles.inspectorMeta}>
                {selectedDayEvents.length === 0
                  ? 'No items scheduled'
                  : selectedDayStats.overdue > 0
                    ? `${selectedDayStats.overdue} overdue · ${selectedDayStats.completed} done`
                    : `${selectedDayStats.pending} pending · ${selectedDayStats.completed} done`}
              </span>
            </div>

            <button
              type="button"
              className={styles.inspectorAddBtn}
              onClick={() => onOpenAddEvent(selectedDateStr)}
            >
              <Symbol name="add" size={14} />
              <span>Book</span>
            </button>
          </div>

          <div className={styles.inspectorBody}>
            {selectedDayEvents.length === 0 ? (
              <div className={styles.inspectorEmpty}>
                <div className={styles.inspectorEmptyIcon}>
                  <Symbol name="calendar_today" size={24} />
                </div>
                <p className={styles.inspectorEmptyTitle}>
                  {normalizedSearch
                    ? `No matches for "${searchQuery}" on this day`
                    : craftFilter === 'fitting'
                      ? 'No fittings on this day'
                      : craftFilter === 'dispatch'
                        ? 'No deliveries due on this day'
                        : 'Open schedule on this day'}
                </p>
                <p className={styles.inspectorEmptySub}>
                  Click Book above to schedule a fitting session or workshop reminder.
                </p>
              </div>
            ) : (
              <div className={styles.inspectorCards}>
                {selectedDayEvents.map((evt) => (
                  <AgendaCard
                    key={evt.id}
                    event={evt}
                    customer={resolveCustomer(evt)}
                    canContactClient={canContactClient}
                    todayStr={todayStr}
                    onToggleStatus={onToggleEventStatus}
                    onOpenVerdict={onOpenVerdict}
                    onWhatsAppReminder={onWhatsAppReminder}
                  />
                ))}
              </div>
            )}

            {/* Coming Up Next preview when selected day has < 3 items */}
            {selectedDayEvents.length < 3 && comingUpNext.length > 0 && (
              <div className={styles.upcomingSection}>
                <h3 className={styles.upcomingHeading}>Coming Up Next</h3>
                <div className={styles.upcomingList}>
                  {comingUpNext.map((evt) => {
                    const isFitting = evt.type === 'fitting';
                    const isDeadline =
                      evt.id.startsWith('order-deadline-') || evt.type === 'dispatch';
                    return (
                      <button
                        key={evt.id}
                        type="button"
                        className={styles.upcomingRow}
                        onClick={() => onSelectDate(evt.date)}
                      >
                        <span
                          className={`${styles.upcomingDot} ${
                            isFitting
                              ? styles.dotFitting
                              : isDeadline
                                ? styles.dotDispatch
                                : styles.dotTask
                          }`}
                        />
                        <div className={styles.upcomingText}>
                          <span className={styles.upcomingTitle}>{evt.title}</span>
                          <span className={styles.upcomingDate}>
                            {parseLocalDate(evt.date).toLocaleDateString('default', {
                              weekday: 'short',
                              month: 'short',
                              day: 'numeric',
                            })}
                            {evt.startTime ? ` · ${evt.startTime}` : ''}
                          </span>
                        </div>
                        <Symbol name="chevron_right" size={15} className={styles.upcomingArrow} />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
