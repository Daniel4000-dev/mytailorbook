// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import type { Order, Customer } from '@/lib/types';

const mockPush = vi.fn();
const mockBack = vi.fn();
const mockUpdateOrder = vi.fn().mockResolvedValue(undefined);
const mockUpdateOrderStatus = vi.fn().mockResolvedValue({ queuedOffline: false });
const mockShowToast = vi.fn();

let mockDataState: {
  orders: Order[];
  customers: Customer[];
  isLoaded: boolean;
  currentShop: { id: string; name: string } | null;
  staffMembers: { uid: string; name: string; role: string }[];
};

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    replace: vi.fn(),
  }),
  usePathname: () => '/fabrics',
}));

vi.mock('next/image', () => ({
  default: (props: React.ImgHTMLAttributes<HTMLImageElement> & { fill?: boolean; unoptimized?: boolean }) => {
    const { fill: _fill, unoptimized: _unopt, ...rest } = props;
    // eslint-disable-next-line @next/next/no-img-element
    return <img {...rest} alt={rest.alt || ''} />;
  },
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    ...mockDataState,
    updateOrder: mockUpdateOrder,
    updateOrderStatus: mockUpdateOrderStatus,
  }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'owner-1', name: 'Chief Cutter' },
  }),
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({
    showToast: mockShowToast,
  }),
}));

vi.mock('@/components/layout/PageLayout/PageLayout', () => ({
  default: ({ header, children }: { header?: React.ReactNode; children: React.ReactNode }) => (
    <div>
      {header}
      <main>{children}</main>
    </div>
  ),
}));

vi.mock('@/components/layout/TopBar/TopBar', () => ({
  default: ({ title }: { title: string }) => <div>{title}</div>,
}));

vi.mock('@/components/layout/NotificationBell/NotificationBell', () => ({
  default: () => <button type="button">Notifications</button>,
}));

vi.mock('../production/_components/CuttingSlipModal', () => ({
  default: ({ isOpen, order }: { isOpen: boolean; order: Order | null }) =>
    isOpen && order ? <div data-testid="cutting-slip-modal">Slip for {order.customerName}</div> : null,
}));

vi.mock('../../app/(app)/production/_components/CuttingSlipModal', () => ({
  default: ({ isOpen, order }: { isOpen: boolean; order: Order | null }) =>
    isOpen && order ? <div data-testid="cutting-slip-modal">Slip for {order.customerName}</div> : null,
}));

import FabricsPage from '../../app/(app)/fabrics/page';

const RICH_CUSTOMERS: Customer[] = [
  {
    id: 'cust-1',
    shopId: 'shop-1',
    fullName: 'Chidi Okafor',
    whatsappNumber: '+2348031234567',
    gender: 'male',
    createdAt: '2026-01-01T00:00:00.000Z',
    measurements: { chest: '42', waist: '34', shoulder: '18.5' },
  },
  {
    id: 'cust-2',
    shopId: 'shop-1',
    fullName: 'Amina Bello',
    whatsappNumber: '+2348097654321',
    gender: 'female',
    createdAt: '2026-01-02T00:00:00.000Z',
    measurements: { bust: '38', waist: '30', hip: '42' },
  },
];

const RICH_ORDERS: Order[] = [
  {
    id: 'ord-rush-01',
    shopId: 'shop-1',
    customerId: 'cust-1',
    customerName: 'Chidi Okafor',
    styleName: 'Senator 2-Piece',
    orderDetails: '4.5 yards navy cashmere, slim collar',
    status: 'Documented',
    priority: 'rush',
    materialSuppliedBy: 'customer',
    dueDate: '2026-12-12T10:00:00.000Z',
    createdAt: '2026-12-09T09:00:00.000Z',
    assignedToName: 'Musa Cutter',
    measurements: { chest: '43', shoulder: '19' },
    images: [
      { url: 'https://example.com/swatch-1.jpg', stage: 'Documented', uploadedAt: '2026-12-09T09:00:00.000Z' },
      { url: 'https://example.com/style-ref-1.jpg', stage: 'Documented', uploadedAt: '2026-12-09T09:01:00.000Z' },
    ],
  } as Order,
  {
    id: 'ord-shop-02',
    shopId: 'shop-1',
    customerId: 'cust-2',
    customerName: 'Amina Bello',
    styleName: 'Silk Kaftan',
    orderDetails: '5 yards emerald silk',
    status: 'Documented',
    priority: 'normal',
    materialSuppliedBy: 'shop',
    dueDate: '2026-12-20T10:00:00.000Z',
    createdAt: '2026-12-10T08:00:00.000Z',
    images: [],
  } as Order,
  {
    id: 'ord-cut-03',
    shopId: 'shop-1',
    customerId: 'cust-1',
    customerName: 'Tunde Ade',
    styleName: 'Agbada Set',
    orderDetails: '7 yards guinea brocade',
    status: 'Cutting',
    priority: 'urgent',
    materialSuppliedBy: 'customer',
    dueDate: '2026-12-15T10:00:00.000Z',
    createdAt: '2026-12-08T08:00:00.000Z',
    images: [{ url: 'https://example.com/brocade.jpg', stage: 'Cutting', uploadedAt: '2026-12-08T08:00:00.000Z' }],
  } as Order,
];

describe('Desktop FabricsPage (Option C Master-Detail Cutting Bench)', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mockDataState = {
      orders: RICH_ORDERS,
      customers: RICH_CUSTOMERS,
      isLoaded: true,
      currentShop: { id: 'shop-1', name: 'Royal Tailoring Workshop' },
      staffMembers: [
        { uid: 's-1', name: 'Musa Cutter', role: 'cutter' },
        { uid: 's-2', name: 'Tope Tailor', role: 'tailor' },
      ],
    };
  });

  it('renders Master-Detail bench with Rich data, multi-photo strip, stepper, filters, and stage advance', async () => {
    render(<FabricsPage />);

    // Inspector auto-selects top-priority Documented order (Chidi Okafor)
    const inspector = screen.getByLabelText('Cutting Bench Inspector');
    expect(inspector.textContent).toContain('Chidi Okafor');
    expect(inspector.textContent).toContain('1 of 2');
    expect(inspector.textContent).toContain('Custom to garment');
    expect(inspector.textContent).toContain('4.5 yds');

    // Multi-photo thumbnail strip switches active preview
    const photo2Btn = screen.getByRole('button', { name: /View photo 2/i });
    fireEvent.click(photo2Btn);
    const heroImg = inspector.querySelector('img');
    expect(heroImg?.getAttribute('src')).toBe('https://example.com/style-ref-1.jpg');

    // Next bundle stepper advances to Amina Bello
    fireEvent.click(screen.getByRole('button', { name: 'Next fabric bundle' }));
    expect(inspector.textContent).toContain('Amina Bello');
    expect(inspector.textContent).toContain('2 of 2');
    expect(inspector.textContent).toContain('Client profile');

    // Prev bundle stepper returns to Chidi Okafor
    fireEvent.click(screen.getByRole('button', { name: 'Previous fabric bundle' }));
    expect(inspector.textContent).toContain('Chidi Okafor');

    // Switch to List View
    fireEvent.click(screen.getByRole('button', { name: 'List view' }));
    expect(screen.getByRole('list', { name: 'Fabric cutting queue list' })).toBeTruthy();

    // Filter by Cloth Source (Shop Material -> only Amina Bello)
    fireEvent.change(screen.getByLabelText('Filter by cloth source'), {
      target: { value: 'shop' },
    });
    expect(inspector.textContent).toContain('Amina Bello');
    expect(inspector.textContent).toContain('1 of 1');

    // Reset cloth source filter back to All
    fireEvent.change(screen.getByLabelText('Filter by cloth source'), {
      target: { value: 'all' },
    });

    // Inline tailor assignment
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tope Tailor' }));
    await waitFor(() => {
      expect(mockUpdateOrder).toHaveBeenCalledWith('ord-rush-01', { assignedToName: 'Tope Tailor' });
    });

    // Primary CTA: Start Cutting Cloth advances stage and opens Cutting Slip modal
    fireEvent.click(screen.getByRole('button', { name: /Start Cutting Cloth/i }));
    await waitFor(() => {
      expect(mockUpdateOrderStatus).toHaveBeenCalledWith(
        'ord-rush-01',
        'Cutting',
        'owner-1',
        'Chief Cutter'
      );
      expect(screen.getByTestId('cutting-slip-modal').textContent).toContain('Chidi Okafor');
    });
  });

  it('renders cleanly with Sparse / Minimal data (no photos, no measurements, unassigned)', () => {
    mockDataState = {
      orders: [
        {
          id: 'ord-sparse-01',
          shopId: 'shop-1',
          customerName: 'Walk-in Client',
          status: 'Documented',
          createdAt: '2026-12-10T06:00:00.000Z',
          images: [],
        } as Order,
      ],
      customers: [],
      isLoaded: true,
      currentShop: null,
      staffMembers: [],
    };

    render(<FabricsPage />);
    const inspector = screen.getByLabelText('Cutting Bench Inspector');
    expect(inspector.textContent).toContain('Walk-in Client');
    expect(inspector.textContent).toContain('No swatch photo attached');
    expect(inspector.textContent).toContain('No body measurements recorded yet.');
    expect(inspector.textContent).toContain('Unassigned (Waiting on table)');
  });

  it('handles Edge-Case / Corrupted data and filter reset without crashing', () => {
    mockDataState = {
      orders: [
        {
          id: 'ord-corrupt-01',
          shopId: 'shop-1',
          customerName: '',
          status: 'Documented',
          dueDate: 'invalid-date-value',
          createdAt: '2026-12-10T06:00:00.000Z',
          measurements: undefined,
          images: [{ url: '', stage: 'Documented', uploadedAt: '' }],
        } as unknown as Order,
      ],
      customers: [],
      isLoaded: true,
      currentShop: { id: 'shop-1', name: 'Test Shop' },
      staffMembers: [],
    };

    render(<FabricsPage />);
    const inspector = screen.getByLabelText('Cutting Bench Inspector');
    expect(inspector.textContent).toContain('Walk-in Client');
    expect(inspector.textContent).toContain('No swatch photo attached');

    // Apply search with no matches -> shows Reset All Filters & empty bench
    fireEvent.change(screen.getByPlaceholderText(/Search client, style, tailor/i), {
      target: { value: 'zzzz-no-match' },
    });
    expect(inspector.textContent).toContain('Cutting Bench Ready');
    const resetBtn = screen.getByRole('button', { name: 'Reset All Filters' });
    fireEvent.click(resetBtn);
    expect(inspector.textContent).toContain('Walk-in Client');
  });
});
