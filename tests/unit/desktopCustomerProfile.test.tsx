/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import type { Customer, Order } from '@/lib/types';

const mockPush = vi.fn();

vi.mock('server-only', () => ({}));

vi.mock('@/app/actions/notebookImport', () => ({
  getCustomerNotebookScansAction: vi.fn().mockResolvedValue({ scans: [] }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/customers/cust-1',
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

vi.mock('@/app/(app)/customers/_components/MeasurementAnatomy', () => ({
  default: ({ notesContent }: { notesContent?: React.ReactNode }) => (
    <div data-testid="measurement-anatomy">{notesContent}</div>
  ),
  FEMALE_MEASUREMENT_POINTS: [{ id: 'bust', name: 'Bust', x: 50, y: 30 }],
  MALE_MEASUREMENT_POINTS: [{ id: 'chest', name: 'Chest', x: 50, y: 30 }],
}));

vi.mock('@/app/(app)/customers/_components/MeasurementHistorySheet', () => ({
  default: () => null,
}));

vi.mock('@/app/(app)/customers/_components/EditCustomerSheet', () => ({
  default: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid="edit-customer-sheet">Edit Client Open</div> : null,
}));

vi.mock('@/app/(app)/customers/_components/StyleProfileSheet', () => ({
  default: () => null,
}));

let mockDataState: {
  currentShop: { id: string; name: string; currency?: string } | null;
  customers: Customer[];
  orders: Order[];
  isLoaded: boolean;
  updateCustomerMeasurements: ReturnType<typeof vi.fn>;
  updateCustomerProfile: ReturnType<typeof vi.fn>;
  deleteCustomer: ReturnType<typeof vi.fn>;
};

vi.mock('@/contexts/DataContext', () => ({
  useData: () => mockDataState,
}));

import CustomerDetailSkeleton from '@/app/(app)/customers/[id]/_components/CustomerDetailSkeleton';
import CustomerProfilePage from '@/app/(app)/customers/[id]/page';

function makeResolvedPromise<T>(value: T): Promise<T> {
  const p = Promise.resolve(value) as Promise<T> & { status?: string; value?: T };
  p.status = 'fulfilled';
  p.value = value;
  return p;
}

describe('CustomerProfilePage — Desktop 2-Column Workspace', () => {
  beforeEach(() => {
    mockPush.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders desktop breadcrumb header, client summary card, and switches tabs with rich data', () => {
    mockDataState = {
      currentShop: { id: 'shop-1', name: 'Crown Stitches', currency: 'NGN' },
      customers: [
        {
          id: 'cust-1',
          shopId: 'shop-1',
          fullName: 'Chinedu Okafor',
          whatsappNumber: '+2348012345678',
          gender: 'male',
          preferredStyles: ['Senator'],
          measurements: { chest: 42 },
          measurementNotes: 'Broad Shoulder',
          createdAt: '2026-01-10T10:00:00Z',
        },
      ],
      orders: [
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
      ],
      isLoaded: true,
      updateCustomerMeasurements: vi.fn().mockResolvedValue({ error: null }),
      updateCustomerProfile: vi.fn().mockResolvedValue({ error: null }),
      deleteCustomer: vi.fn().mockResolvedValue({ error: null }),
    };

    render(<CustomerProfilePage params={makeResolvedPromise({ id: 'cust-1' })} />);

    // Desktop breadcrumb & actions
    expect(screen.getByRole('button', { name: /Customers/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Edit Client/i })).toBeTruthy();
    expect(screen.getByTestId('measurement-anatomy')).toBeTruthy();

    // Clicking Edit Client opens the edit modal
    fireEvent.click(screen.getByRole('button', { name: /Edit Client/i }));
    expect(screen.getByTestId('edit-customer-sheet')).toBeTruthy();

    // Switching to Orders tab reveals order history
    fireEvent.click(screen.getByRole('tab', { name: /Orders/i }));
    expect(screen.getByText('Order History')).toBeTruthy();
    expect(screen.getByText('Navy wool 2-piece')).toBeTruthy();
  });

  it('renders sparse customer cleanly with zero orders and no measurements', () => {
    mockDataState = {
      currentShop: { id: 'shop-1', name: 'Crown Stitches', currency: 'NGN' },
      customers: [
        {
          id: 'cust-sparse',
          shopId: 'shop-1',
          fullName: 'New Walk-in',
          whatsappNumber: '+2348000000000',
          createdAt: '2026-02-01T10:00:00Z',
        },
      ],
      orders: [],
      isLoaded: true,
      updateCustomerMeasurements: vi.fn().mockResolvedValue({ error: null }),
      updateCustomerProfile: vi.fn().mockResolvedValue({ error: null }),
      deleteCustomer: vi.fn().mockResolvedValue({ error: null }),
    };

    render(<CustomerProfilePage params={makeResolvedPromise({ id: 'cust-sparse' })} />);
    expect(screen.getByRole('heading', { level: 2, name: 'New Walk-in' })).toBeTruthy();
    expect(screen.getByText('All Settled')).toBeTruthy();
  });

  it('renders customer-not-found edge case safely', () => {
    mockDataState = {
      currentShop: null,
      customers: [],
      orders: [],
      isLoaded: true,
      updateCustomerMeasurements: vi.fn(),
      updateCustomerProfile: vi.fn(),
      deleteCustomer: vi.fn(),
    };

    render(<CustomerProfilePage params={makeResolvedPromise({ id: 'missing-id' })} />);
    expect(screen.getByText('Customer not found')).toBeTruthy();
  });

  it('renders zero-flash 2-column skeleton', () => {
    render(<CustomerDetailSkeleton />);
    expect(screen.getByTestId('customer-detail-skeleton')).toBeTruthy();
  });
});

