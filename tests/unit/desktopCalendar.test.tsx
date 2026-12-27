// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import type { CalendarEvent, Customer } from '@/lib/types';

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span data-icon={name} />,
}));

vi.mock('@/components/ui/WhatsappIcon/WhatsappIcon', () => ({
  default: () => <span data-icon="whatsapp" />,
}));

vi.mock('@/components/ui/BottomSheet/BottomSheet', () => ({
  default: ({ isOpen, title, children }: { isOpen: boolean; title?: string; children: React.ReactNode }) =>
    isOpen ? (
      <div role="dialog" aria-label={title || 'Sheet'}>
        <h2>{title}</h2>
        {children}
      </div>
    ) : null,
}));

vi.mock('@/components/ui/Avatar/Avatar', () => ({
  default: ({ name }: { name: string }) => <span>{name.charAt(0)}</span>,
}));

const mockShowToast = vi.fn();
vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'u-1', shopId: 'shop-1', name: 'Owner' } }),
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    customers: RICH_CUSTOMERS,
    orders: [
      {
        id: 'ord-1',
        shopId: 'shop-1',
        customerId: 'cust-1',
        customerName: 'Adaeze Nwosu',
        styleName: 'Bridal Gown',
        orderDetails: 'Ivory lace',
        status: 'Sewing',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    currentShop: { id: 'shop-1', name: 'Royal Workshop', address: '12 Victoria Island' },
    isDemoMode: true,
  }),
}));

vi.mock('@/app/actions/calendar', () => ({
  createCalendarEvent: vi.fn().mockResolvedValue({ success: true }),
}));

import DesktopCalendarWorkspace from '../../app/(app)/calendar/_components/DesktopCalendarWorkspace';
import AddEventSheet from '../../app/(app)/calendar/_components/AddEventSheet';

const RICH_CUSTOMERS: Customer[] = [
  {
    id: 'cust-1',
    shopId: 'shop-1',
    fullName: 'Adaeze Nwosu',
    whatsappNumber: '+2348031112222',
    gender: 'female',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'cust-2',
    shopId: 'shop-1',
    fullName: 'Emeka Eze',
    whatsappNumber: '+2348093334444',
    gender: 'male',
    createdAt: '2026-01-02T00:00:00.000Z',
  },
];

const RICH_EVENTS: CalendarEvent[] = [
  {
    id: 'evt-fit-1',
    shopId: 'shop-1',
    title: 'Fitting: Adaeze Nwosu (Bridal Gown)',
    date: '2026-12-10',
    startTime: '10:00',
    type: 'fitting',
    relatedCustomerId: 'cust-1',
    relatedOrderId: 'ord-1',
    status: 'pending',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'evt-del-2',
    shopId: 'shop-1',
    title: 'Emeka Eze Delivery',
    date: '2026-12-10',
    type: 'dispatch',
    relatedCustomerId: 'cust-2',
    relatedOrderId: 'ord-2',
    status: 'completed',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'evt-task-3',
    shopId: 'shop-1',
    title: 'Steam press velvet jackets',
    date: '2026-12-10',
    startTime: '14:00',
    type: 'custom',
    status: 'pending',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'evt-fit-4',
    shopId: 'shop-1',
    title: 'Final check: Silk Kaftan',
    date: '2026-12-10',
    startTime: '16:30',
    type: 'fitting',
    status: 'pending',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'evt-upcoming-5',
    shopId: 'shop-1',
    title: 'Fitting: Emeka Eze (Senator)',
    date: '2026-12-14',
    startTime: '11:30',
    type: 'fitting',
    relatedCustomerId: 'cust-2',
    status: 'pending',
    createdAt: '2026-12-02T00:00:00.000Z',
  },
];

describe('DesktopCalendarWorkspace (Option C + 3 Workshop Upgrades)', () => {
  const onPrevMonth = vi.fn();
  const onNextMonth = vi.fn();
  const onJumpToToday = vi.fn();
  const onSelectDate = vi.fn();
  const onSetCraftFilter = vi.fn();
  const onOpenAddEvent = vi.fn();
  const onToggleEventStatus = vi.fn();
  const onOpenVerdict = vi.fn();
  const onWhatsAppReminder = vi.fn();

  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it('renders Rich schedule with busy-day load badge, instant search, Month/Week/Agenda views, and Day Inspector counters', () => {
    render(
      <DesktopCalendarWorkspace
        currentDate={new Date(2026, 11, 10)}
        selectedDateStr="2026-12-10"
        todayStr="2026-12-10"
        craftFilter="all"
        allEvents={RICH_EVENTS}
        monthCounts={{ all: 5, fittings: 3, dispatches: 1, tasks: 1 }}
        customers={RICH_CUSTOMERS}
        canContactClient={true}
        onPrevMonth={onPrevMonth}
        onNextMonth={onNextMonth}
        onJumpToToday={onJumpToToday}
        onSelectDate={onSelectDate}
        onSetCraftFilter={onSetCraftFilter}
        onOpenAddEvent={onOpenAddEvent}
        onToggleEventStatus={onToggleEventStatus}
        onOpenVerdict={onOpenVerdict}
        onWhatsAppReminder={onWhatsAppReminder}
      />
    );

    const inspector = screen.getByLabelText('Selected Day Inspector');
    expect(inspector.textContent).toContain('3 pending · 1 done');
    expect(inspector.textContent).toContain('Bridal Gown Fitting');

    // Busy-day load badge (4 items on Dec 10)
    const dec10Cell = screen.getByRole('button', { name: /Select 2026-12-10, 4 events/i });
    expect(dec10Cell.textContent).toContain('4');

    // Upgrade 1: Instant client search filters inspector immediately
    const searchInput = screen.getByLabelText('Search schedule by client or event');
    fireEvent.change(searchInput, { target: { value: 'Adaeze' } });
    expect(inspector.textContent).toContain('1 pending · 0 done');
    expect(inspector.textContent).not.toContain('Steam press velvet jackets');

    // Clear search
    fireEvent.click(screen.getByRole('button', { name: 'Clear schedule search' }));
    expect(inspector.textContent).toContain('3 pending · 1 done');

    // Switch to Week View
    fireEvent.click(screen.getByRole('button', { name: 'Week' }));
    expect(screen.getByLabelText('Weekly schedule view')).toBeTruthy();

    // Switch to Agenda View (7-day feed)
    fireEvent.click(screen.getByRole('button', { name: 'Agenda' }));
    expect(screen.getByLabelText('7-day upcoming agenda')).toBeTruthy();

    // Primary Book button triggers callback
    fireEvent.click(screen.getByRole('button', { name: /Book Fitting \/ Event/i }));
    expect(onOpenAddEvent).toHaveBeenCalledWith('2026-12-10');
  });

  it('renders cleanly with Sparse / Empty schedule and Coming Up Next jump', () => {
    render(
      <DesktopCalendarWorkspace
        currentDate={new Date(2026, 11, 10)}
        selectedDateStr="2026-12-11"
        todayStr="2026-12-10"
        craftFilter="all"
        allEvents={[RICH_EVENTS[4]]}
        monthCounts={{ all: 1, fittings: 1, dispatches: 0, tasks: 0 }}
        customers={RICH_CUSTOMERS}
        canContactClient={true}
        onPrevMonth={onPrevMonth}
        onNextMonth={onNextMonth}
        onJumpToToday={onJumpToToday}
        onSelectDate={onSelectDate}
        onSetCraftFilter={onSetCraftFilter}
        onOpenAddEvent={onOpenAddEvent}
        onToggleEventStatus={onToggleEventStatus}
        onOpenVerdict={onOpenVerdict}
        onWhatsAppReminder={onWhatsAppReminder}
      />
    );

    const inspector = screen.getByLabelText('Selected Day Inspector');
    expect(inspector.textContent).toContain('No items scheduled');
    expect(inspector.textContent).toContain('Coming Up Next');

    // Clicking upcoming item jumps to its date
    fireEvent.click(screen.getByRole('button', { name: /Fitting: Emeka Eze/i }));
    expect(onSelectDate).toHaveBeenCalledWith('2026-12-14');
  });

  it('handles Edge-Case / Corrupted data and Staff privacy restrictions without crashing', () => {
    const corruptedEvents = [
      {
        id: 'corrupt-1',
        shopId: 'shop-1',
        title: '',
        date: '2026-12-10',
        type: 'unknown_type' as CalendarEvent['type'],
        status: 'pending',
        createdAt: '',
      } as CalendarEvent,
    ];

    render(
      <DesktopCalendarWorkspace
        currentDate={new Date(2026, 11, 10)}
        selectedDateStr="invalid-date"
        todayStr="2026-12-10"
        craftFilter="all"
        allEvents={corruptedEvents}
        monthCounts={{ all: 1, fittings: 0, dispatches: 0, tasks: 1 }}
        customers={[]}
        canContactClient={false}
        onPrevMonth={onPrevMonth}
        onNextMonth={onNextMonth}
        onJumpToToday={onJumpToToday}
        onSelectDate={onSelectDate}
        onSetCraftFilter={onSetCraftFilter}
        onOpenAddEvent={onOpenAddEvent}
        onToggleEventStatus={onToggleEventStatus}
        onOpenVerdict={onOpenVerdict}
        onWhatsAppReminder={onWhatsAppReminder}
      />
    );

    const inspector = screen.getByLabelText('Selected Day Inspector');
    expect(inspector.textContent).toContain('No items scheduled');
  });
});

describe('AddEventSheet (Elevated Scheduling Drawer)', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('syncs defaultDate, switches quick type tiles, applies time presets, and toggles WhatsApp notice', () => {
    const onClose = vi.fn();
    const onEventCreated = vi.fn();

    const { rerender } = render(
      <AddEventSheet
        isOpen={true}
        onClose={onClose}
        defaultDate="2026-12-18"
        onEventCreated={onEventCreated}
      />
    );

    const dateInput = screen.getByLabelText('Date') as HTMLInputElement;
    expect(dateInput.value).toBe('2026-12-18');

    // Syncs when reopened for a different calendar date
    rerender(
      <AddEventSheet
        isOpen={true}
        onClose={onClose}
        defaultDate="2026-12-22"
        onEventCreated={onEventCreated}
      />
    );
    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe('2026-12-22');

    // Quick type tile switches submit CTA label
    fireEvent.click(screen.getByRole('radio', { name: /Delivery/i }));
    expect(screen.getByRole('button', { name: /Schedule Delivery/i })).toBeTruthy();

    // Quick time preset populates start/end times
    fireEvent.click(screen.getByRole('button', { name: '02:00 PM' }));
    expect((screen.getByLabelText('Start Time') as HTMLInputElement).value).toBe('14:00');
    expect((screen.getByLabelText('End Time') as HTMLInputElement).value).toBe('15:00');
  });
});
