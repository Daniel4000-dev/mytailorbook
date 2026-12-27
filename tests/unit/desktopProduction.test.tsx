/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import type { Customer, Order, User } from '@/lib/types';

const mockPush = vi.fn();
const mockUpdateOrderStatus = vi.fn().mockResolvedValue({ error: null });
const mockUpdateOrder = vi.fn().mockResolvedValue({ error: null });

vi.mock('server-only', () => ({}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/production',
}));

vi.mock('@/lib/hooks/useIsDesktop', () => ({
  useIsDesktop: () => true,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'owner-1', name: 'Chief Tailor', role: 'OrgAdmin', shopId: 'shop-1' },
    isOwner: true,
    loading: false,
  }),
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

vi.mock('@/app/actions/calendar', () => ({
  createCalendarEvent: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock('@/app/actions', () => ({
  getDeliveredOrdersArchiveAction: vi.fn().mockResolvedValue({ orders: [], total: 0, hasMore: false }),
}));

vi.mock('@/app/(app)/production/_components/CuttingSlipModal', () => ({
  default: ({ isOpen, order }: { isOpen: boolean; order: Order | null }) =>
    isOpen && order ? <div data-testid="cutting-slip-modal">{order.customerName} Slip</div> : null,
}));

vi.mock('@/app/(app)/production/_components/ScheduleFittingPromptModal', () => ({
  default: () => null,
}));

vi.mock('@/app/(app)/production/[orderId]/_components/HandoverPaymentSheet', () => ({
  default: () => null,
}));

vi.mock('@/components/production/DeliveryFitPromptDialog', () => ({
  default: () => null,
}));

vi.mock('@/app/(app)/production/_components/ProductionFilterSheet', () => ({
  default: () => null,
}));

let mockDataState: {
  orders: Order[];
  customers: Customer[];
  staffMembers: User[];
  currentShop: { id: string; name: string; currency?: string } | null;
  isLoaded: boolean;
  updateOrderStatus: typeof mockUpdateOrderStatus;
  updateOrder: typeof mockUpdateOrder;
  exceptions: Array<{ id: string; orderId: string; endDate?: string }>;
};

vi.mock('@/contexts/DataContext', () => ({
  useData: () => mockDataState,
}));

import ProductionBoard from '@/app/(app)/production/_components/ProductionBoard';

const richOrders: Order[] = [
  {
    id: 'ord-1',
    shopId: 'shop-1',
    customerId: 'c1',
    customerName: 'Chinedu Okafor',
    styleName: 'Senator',
    orderDetails: 'Navy wool 2-piece',
    status: 'Documented',
    priority: 'rush',
    assignedTo: 'staff-1',
    assignedToName: 'Tunde Cutter',
    totalBill: 90000,
    depositPaid: 30000,
    dueDate: '2026-12-15',
    createdAt: '2026-11-01T10:00:00Z',
    updatedAt: '2026-11-01T10:00:00Z',
  } as Order,
  {
    id: 'ord-2',
    shopId: 'shop-1',
    customerId: 'c2',
    customerName: 'Amaka Bello',
    styleName: 'Corset Gown',
    orderDetails: 'Emerald silk gown',
    status: 'Sewing',
    priority: 'normal',
    assignedTo: 'staff-2',
    assignedToName: 'Sade Finisher',
    totalBill: 140000,
    depositPaid: 140000,
    dueDate: '2026-12-22',
    createdAt: '2026-11-02T10:00:00Z',
    updatedAt: '2026-11-02T10:00:00Z',
  } as Order,
  {
    id: 'ord-3',
    shopId: 'shop-1',
    customerId: 'c3',
    customerName: 'Bola Adeyemi',
    styleName: 'Agbada',
    orderDetails: 'Ivory ceremonial agbada',
    status: 'Delivered',
    priority: 'normal',
    assignedTo: 'staff-1',
    assignedToName: 'Tunde Cutter',
    totalBill: 250000,
    depositPaid: 250000,
    dueDate: '2026-12-07',
    createdAt: new Date(Date.now() - 5 * 86_400_000).toISOString(),
    updatedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  } as Order,
  {
    id: 'ord-4',
    shopId: 'shop-1',
    customerId: 'c4',
    customerName: 'Femi Balogun',
    styleName: 'Kaftan',
    orderDetails: 'Archived beige kaftan',
    status: 'Delivered',
    priority: 'normal',
    assignedTo: 'staff-1',
    assignedToName: 'Tunde Cutter',
    totalBill: 80000,
    depositPaid: 80000,
    dueDate: '2026-09-10',
    createdAt: new Date(Date.now() - 90 * 86_400_000).toISOString(),
    updatedAt: new Date(Date.now() - 60 * 86_400_000).toISOString(),
  } as Order,
];

const richStaff: User[] = [
  { uid: 'staff-1', name: 'Tunde Cutter', role: 'Staff', shopId: 'shop-1', email: 'tunde@shop.test' } as User,
  { uid: 'staff-2', name: 'Sade Finisher', role: 'Staff', shopId: 'shop-1', email: 'sade@shop.test' } as User,
];

describe('ProductionBoard — Desktop Kanban, Table View & Staff Filter', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockUpdateOrderStatus.mockClear();
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders desktop executive header, switches between Board and Table views, sorts, and filters by tailor', () => {
    mockDataState = {
      orders: richOrders,
      customers: [],
      staffMembers: richStaff,
      currentShop: { id: 'shop-1', name: 'Crown Stitches', currency: 'NGN' },
      isLoaded: true,
      updateOrderStatus: mockUpdateOrderStatus,
      updateOrder: mockUpdateOrder,
      exceptions: [],
    };

    render(<ProductionBoard userRole="OrgAdmin" />);

    expect(screen.getByRole('heading', { level: 1, name: 'Production' })).toBeTruthy();
    expect(screen.getByText('2 active')).toBeTruthy();
    expect(screen.getByRole('link', { name: /New Order/i })).toBeTruthy();

    // Board hides Delivered column by default (4 active columns) and provides Phase 1 Grace Window toggle
    expect(screen.queryByText('Bola Adeyemi')).toBeNull();
    expect(screen.queryByText('Femi Balogun')).toBeNull();
    const deliveredToggle = screen.getByRole('button', { name: /Recent Delivered \(1\)/i });
    fireEvent.click(deliveredToggle);
    // Only the recent (<= 14d) delivery appears on the Kanban board; 60-day-old settled order stays archived
    expect(screen.getByText('Bola Adeyemi')).toBeTruthy();
    expect(screen.queryByText('Femi Balogun')).toBeNull();

    // Clicking "View all 2 in Archive" jumps straight to Table view -> Delivered tab showing both delivered orders
    fireEvent.click(screen.getByRole('button', { name: /View all 2 in Archive/i }));
    const archiveTable = screen.getByRole('table', { name: 'Production orders table' });
    expect(within(archiveTable).getByText('Bola Adeyemi')).toBeTruthy();
    expect(within(archiveTable).getByText('Femi Balogun')).toBeTruthy();

    // Phase 2 Archive actions: Repeat order (with deep repeatOrder pre-fill) & Receipt
    const repeatButtons = within(archiveTable).getAllByRole('button', { name: /Repeat/i });
    fireEvent.click(repeatButtons[0]);
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('/orders/new?customer='));
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('&repeatOrder='));

    fireEvent.click(within(archiveTable).getByRole('button', { name: /Receipt for Bola Adeyemi/i }));
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('/receipt/'));

    // Switch back to Board view to verify 1-click Kanban advance button
    fireEvent.click(screen.getByRole('tab', { name: /Board/i }));
    fireEvent.click(screen.getByRole('button', { name: /Hide Recent Delivered/i }));
    expect(screen.queryByText('Bola Adeyemi')).toBeNull();

    // Compact Kanban card exposes a 1-click advance button
    fireEvent.click(screen.getByRole('button', { name: /Move to Cutting/i }));
    expect(mockUpdateOrderStatus).toHaveBeenCalledWith('ord-1', 'Cutting', 'owner-1', 'Chief Tailor');

    // Switch to Table view and select Active tab (excludes Delivered)
    fireEvent.click(screen.getByRole('tab', { name: /Table/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Active/i }));
    const table = screen.getByRole('table', { name: 'Production orders table' });
    expect(table).toBeTruthy();
    expect(within(table).getByText('Chinedu Okafor')).toBeTruthy();
    expect(within(table).getByText('Amaka Bello')).toBeTruthy();
    expect(within(table).queryByText('Bola Adeyemi')).toBeNull();
    expect(within(table).getByText('Tunde Cutter')).toBeTruthy();

    // Sort by Balance (highest balance owed first -> Chinedu Okafor has 60,000 due)
    fireEvent.click(within(table).getByRole('button', { name: /Balance/i }));
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows[0].textContent).toContain('Chinedu Okafor');

    // Open Cutting Slip directly from table action
    fireEvent.click(within(table).getByRole('button', { name: /Cutting slip for Chinedu Okafor/i }));
    expect(screen.getByTestId('cutting-slip-modal')).toBeTruthy();

    // Filter by tailor dropdown
    const tailorSelect = screen.getByLabelText('Filter by tailor');
    fireEvent.change(tailorSelect, { target: { value: 'staff-2' } });
    expect(within(table).getByText('Amaka Bello')).toBeTruthy();
    expect(within(table).queryByText('Chinedu Okafor')).toBeNull();
  });

  it('shows filtered empty state in Board view when search has no matches and resets cleanly', () => {
    mockDataState = {
      orders: richOrders,
      customers: [],
      staffMembers: richStaff,
      currentShop: { id: 'shop-1', name: 'Crown Stitches', currency: 'NGN' },
      isLoaded: true,
      updateOrderStatus: mockUpdateOrderStatus,
      updateOrder: mockUpdateOrder,
      exceptions: [],
    };

    render(<ProductionBoard userRole="OrgAdmin" />);
    const searchInput = screen.getByPlaceholderText(/Search by customer or garment/i);
    fireEvent.change(searchInput, { target: { value: 'nonexistent-xyz' } });
    expect(screen.getByText('No matching production orders')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Reset all filters/i }));
    expect(screen.getByText('Chinedu Okafor')).toBeTruthy();
  });

  it('renders sparse empty state cleanly in Table view when there are no orders', () => {
    mockDataState = {
      orders: [],
      customers: [],
      staffMembers: [],
      currentShop: { id: 'shop-1', name: 'Crown Stitches', currency: 'NGN' },
      isLoaded: true,
      updateOrderStatus: mockUpdateOrderStatus,
      updateOrder: mockUpdateOrder,
      exceptions: [],
    };

    render(<ProductionBoard userRole="OrgAdmin" />);
    fireEvent.click(screen.getByRole('tab', { name: /Table/i }));
    expect(screen.getByText('No matching production orders')).toBeTruthy();
  });

  it('handles edge-case / corrupted order data safely in Table view without crashing', () => {
    mockDataState = {
      orders: [
        {
          id: 'ord-edge',
          shopId: 'shop-1',
          customerId: 'c-edge',
          customerName: '',
          orderDetails: '',
          status: 'Cutting',
          priority: 'normal',
          totalBill: 0,
          depositPaid: 0,
          dueDate: 'not-a-date',
          createdAt: '2026-11-01T10:00:00Z',
          updatedAt: '2026-11-01T10:00:00Z',
        } as Order,
      ],
      customers: [],
      staffMembers: [],
      currentShop: null,
      isLoaded: true,
      updateOrderStatus: mockUpdateOrderStatus,
      updateOrder: mockUpdateOrder,
      exceptions: [],
    };

    render(<ProductionBoard userRole="OrgAdmin" />);
    fireEvent.click(screen.getByRole('tab', { name: /Table/i }));
    const table = screen.getByRole('table', { name: 'Production orders table' });
    expect(within(table).getByText('Workshop Batch')).toBeTruthy();
    expect(within(table).getByText('Not set')).toBeTruthy();
  });

  it('renders zero-flash loading skeleton while data is loading', () => {
    mockDataState = {
      orders: [],
      customers: [],
      staffMembers: [],
      currentShop: null,
      isLoaded: false,
      updateOrderStatus: mockUpdateOrderStatus,
      updateOrder: mockUpdateOrder,
      exceptions: [],
    };

    render(<ProductionBoard userRole="OrgAdmin" />);
    expect(screen.getByTestId('production-board-skeleton')).toBeTruthy();
  });
});

