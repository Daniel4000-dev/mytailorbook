/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import type { Customer, Order } from '@/lib/types';

const mockPush = vi.fn();

vi.mock('server-only', () => ({}));

vi.mock('@/app/actions', () => ({
  getApprovedStyleNamesAction: vi.fn().mockResolvedValue([]),
  getCustomerStyleOutreachAction: vi.fn().mockResolvedValue({}),
  markCustomerStyleContactedAction: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/customers',
}));

vi.mock('next/image', () => ({
  default: (props: React.ImgHTMLAttributes<HTMLImageElement>) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={props.alt || ''} src={typeof props.src === 'string' ? props.src : ''} />
  ),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    isOwner: true,
    loading: false,
    user: { uid: 'owner-1', name: 'Chief Tailor', role: 'owner' },
  }),
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

vi.mock('@/components/layout/TopBar/TopBar', () => ({
  default: ({ title }: { title?: string }) => <div data-testid="mobile-topbar">{title}</div>,
}));

vi.mock('@/components/ui/NotificationBell/NotificationBell', () => ({
  default: () => <div data-testid="notification-bell" />,
}));

vi.mock('@/app/(app)/customers/_components/AddCustomerSheet', () => ({
  default: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid="add-customer-sheet">Add Customer Sheet Open</div> : null,
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => Promise.resolve({ data: [], error: null }),
        }),
      }),
    }),
  }),
}));

let mockDataState: {
  currentShop: { id: string; name: string; currency?: string; slug?: string } | null;
  customers: Customer[];
  orders: Order[];
  isLoaded: boolean;
  isPreviewMode: boolean;
  setPreviewMode: () => void;
};

vi.mock('@/contexts/DataContext', () => ({
  useData: () => mockDataState,
}));

import CustomersPage from '@/app/(app)/customers/page';

const richCustomers: Customer[] = [
  {
    id: 'cust-1',
    shopId: 'shop-1',
    fullName: 'Chinedu Okafor',
    whatsappNumber: '+2348012345678',
    gender: 'male',
    preferredStyles: ['Senator', 'Agbada'],
    createdAt: '2026-01-10T10:00:00Z',
  },
  {
    id: 'cust-2',
    shopId: 'shop-1',
    fullName: 'Amaka Bello',
    whatsappNumber: '+2348098765432',
    gender: 'female',
    preferredStyles: ['Corset Gown'],
    createdAt: '2026-01-12T10:00:00Z',
  },
];

const richOrders: Order[] = [
  {
    id: 'ord-1',
    shopId: 'shop-1',
    customerId: 'cust-1',
    customerName: 'Chinedu Okafor',
    styleName: 'Senator',
    orderDetails: 'Navy wool 2-piece',
    status: 'Sewing',
    priority: 'normal',
    totalBill: 85000,
    depositPaid: 35000,
    dueDate: '2026-12-20',
    createdAt: '2026-11-01T10:00:00Z',
    updatedAt: '2026-11-01T10:00:00Z',
  } as Order,
  {
    id: 'ord-2',
    shopId: 'shop-1',
    customerId: 'cust-2',
    customerName: 'Amaka Bello',
    styleName: 'Corset Gown',
    orderDetails: 'Emerald silk gown',
    status: 'Ready',
    priority: 'normal',
    totalBill: 120000,
    depositPaid: 120000,
    dueDate: '2026-12-18',
    createdAt: '2026-11-05T10:00:00Z',
    updatedAt: '2026-11-05T10:00:00Z',
  } as Order,
];

describe('CustomersPage — Desktop Directory & Table', () => {
  beforeEach(() => {
    mockPush.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders desktop header, KPIs, and semantic client data table with rich data and interactive filters', () => {
    mockDataState = {
      currentShop: { id: 'shop-1', name: 'Crown Stitches', currency: 'NGN', slug: 'crown-stitches' },
      customers: richCustomers,
      orders: richOrders,
      isLoaded: true,
      isPreviewMode: false,
      setPreviewMode: vi.fn(),
    };

    render(<CustomersPage />);

    // Desktop executive header + table present
    expect(screen.getByRole('heading', { level: 1, name: 'Customers' })).toBeTruthy();
    const table = screen.getByRole('table', { name: 'Customer directory' });
    expect(table).toBeTruthy();

    // Table rows contain both clients, their active status, and balance/settled state
    expect(within(table).getByText('Chinedu Okafor')).toBeTruthy();
    expect(within(table).getByText('Amaka Bello')).toBeTruthy();
    expect(within(table).getByText('Ready for pickup')).toBeTruthy();
    expect(within(table).getByText('Settled')).toBeTruthy();

    // Clicking Client column header sorts alphabetically (Amaka Bello before Chinedu Okafor)
    const clientSortBtn = within(table).getByRole('button', { name: /Client/i });
    fireEvent.click(clientSortBtn);
    const bodyRows = within(table).getAllByRole('row').slice(1);
    expect(bodyRows[0].textContent).toContain('Amaka Bello');
    expect(bodyRows[1].textContent).toContain('Chinedu Okafor');

    // Clicking Balance column header sorts highest balance owed first (Chinedu Okafor has 50,000 due)
    const balanceSortBtn = within(table).getByRole('button', { name: /Balance/i });
    fireEvent.click(balanceSortBtn);
    const balanceSortedRows = within(table).getAllByRole('row').slice(1);
    expect(balanceSortedRows[0].textContent).toContain('Chinedu Okafor');

    // Search filters down to matching client
    const searchInput = screen.getByPlaceholderText('Search clients, styles, phone...');
    fireEvent.change(searchInput, { target: { value: 'Amaka' } });
    expect(within(table).getByText('Amaka Bello')).toBeTruthy();
    expect(within(table).queryByText('Chinedu Okafor')).toBeNull();

    // Clear search and click desktop New Client CTA
    fireEvent.change(searchInput, { target: { value: '' } });
    const newClientButtons = screen.getAllByRole('button', { name: /New Client/i });
    fireEvent.click(newClientButtons[0]);
    expect(screen.getByTestId('add-customer-sheet')).toBeTruthy();
  });

  it('renders sparse empty state cleanly when there are no customers', () => {
    mockDataState = {
      currentShop: { id: 'shop-1', name: 'Crown Stitches', currency: 'NGN' },
      customers: [],
      orders: [],
      isLoaded: true,
      isPreviewMode: false,
      setPreviewMode: vi.fn(),
    };

    render(<CustomersPage />);

    expect(screen.getByText('No customers yet')).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'Customer directory' })).toBeNull();
  });

  it('handles edge-case / corrupted client data safely without crashing', () => {
    mockDataState = {
      currentShop: null,
      customers: [
        {
          id: 'cust-edge',
          shopId: 'shop-1',
          fullName: 'Minimal Client',
          whatsappNumber: '',
          createdAt: 'not-a-valid-date',
        } as Customer,
      ],
      orders: [],
      isLoaded: true,
      isPreviewMode: false,
      setPreviewMode: vi.fn(),
    };

    render(<CustomersPage />);

    const table = screen.getByRole('table', { name: 'Customer directory' });
    expect(within(table).getByText('Minimal Client')).toBeTruthy();
    expect(within(table).getByText('No orders yet')).toBeTruthy();
  });

  it('renders zero-flash loading skeleton while data is loading', () => {
    mockDataState = {
      currentShop: null,
      customers: [],
      orders: [],
      isLoaded: false,
      isPreviewMode: false,
      setPreviewMode: vi.fn(),
    };

    render(<CustomersPage />);

    expect(screen.getByTestId('customers-skeleton')).toBeTruthy();
  });
});
