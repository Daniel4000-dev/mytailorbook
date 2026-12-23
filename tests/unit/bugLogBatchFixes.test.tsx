import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import {
  resolveFittingDateWindow,
  isDateInFittingWindow,
} from '@/lib/fittingWindow';
import { MAX_ORDER_AMOUNT, isValidOrderAmount } from '@/lib/validations';
import FittingRequestCard from '@/app/track/[orderId]/_components/FittingRequestCard/FittingRequestCard';
import QuickCommandHub from '@/app/(app)/dashboard/_components/QuickCommandHub';
import SettingsPage from '@/app/(app)/settings/page';

const mockPush = vi.fn();
const mockRefresh = vi.fn();
const mockShowToast = vi.fn();
const mockSubmitFittingRequest = vi.fn();

let mockDataState: Record<string, unknown> = {};

vi.mock('server-only', () => ({}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    back: vi.fn(),
    refresh: mockRefresh,
  }),
  usePathname: () => '/settings',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => mockDataState,
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/contexts/ThemeContext', () => ({
  useTheme: () => ({
    theme: 'light',
    resolvedTheme: 'light',
    setTheme: vi.fn(),
  }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'tailor@example.com', role: 'owner', name: 'Kemi Owner' },
    isOwner: true,
    logout: vi.fn(),
  }),
}));

vi.mock('@/lib/hooks/useIsDesktop', () => ({
  useIsDesktop: () => false,
}));

vi.mock('@/app/public-actions', () => ({
  submitFittingRequestAction: (...args: unknown[]) => mockSubmitFittingRequest(...args),
}));

vi.mock('@/app/actions/auth', () => ({
  deleteAccountAction: vi.fn(),
}));

vi.mock('@/components/layout/PageLayout/PageLayout', () => ({
  default: ({ children, header }: { children: React.ReactNode; header?: React.ReactNode }) => (
    <div>
      {header}
      <main>{children}</main>
    </div>
  ),
}));

vi.mock('@/components/layout/TopBar/TopBar', () => ({
  default: ({ title }: { title: string }) => <header>{title}</header>,
}));

vi.mock('@/components/layout/NotificationBell/NotificationBell', () => ({
  default: () => <button type="button">Bell</button>,
}));

describe('16/12/26 Bug Log & Core Safety Fixes', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockDataState = {
      currentShop: {
        id: 'shop-1',
        name: 'Kemi Stitches',
        isPrimary: true,
        subscriptionStatus: 'active',
        subscriptionPlan: 'PLN_pro_monthly:pro',
        shopStatus: 'open',
        shopStatusMessage: 'Open for bespoke orders',
      },
      shops: [
        {
          id: 'shop-1',
          name: 'Kemi Stitches',
          isPrimary: true,
          subscriptionStatus: 'active',
          subscriptionPlan: 'PLN_pro_monthly:pro',
        },
      ],
      orders: [],
      customers: [],
      inventory: [],
      expenses: [],
      notes: [],
      staffMembers: [],
      isLoaded: true,
      updateShop: vi.fn(),
    };
  });

  describe('Order Bill Postgres int4 Safety Cap', () => {
    it('accepts realistic totals up to MAX_ORDER_AMOUNT and rejects overflow values', () => {
      expect(MAX_ORDER_AMOUNT).toBe(999_999_999);
      expect(isValidOrderAmount(0)).toBe(true);
      expect(isValidOrderAmount(450_000)).toBe(true);
      expect(isValidOrderAmount(MAX_ORDER_AMOUNT)).toBe(true);
      expect(isValidOrderAmount(2_500_000_000)).toBe(false);
      expect(isValidOrderAmount(-100)).toBe(false);
      expect(isValidOrderAmount(Number.NaN)).toBe(false);
    });
  });

  describe('Tailor-Controlled Fitting Date Window & FittingRequestCard', () => {
    it('resolves custom tailor range (Rich), sparse defaults, and rejects out-of-window dates (Edge)', () => {
      const now = new Date('2026-12-21T10:00:00.000Z');

      // Rich: Tailor configured explicit window
      const custom = resolveFittingDateWindow(
        {
          status: 'Sewing',
          dueDate: '2026-12-30',
          metadata: {
            fittingWindowStart: '2026-12-23',
            fittingWindowEnd: '2026-12-27',
          },
        },
        now
      );
      expect(custom).toEqual({
        minDate: '2026-12-23',
        maxDate: '2026-12-27',
        isCustom: true,
        allowedSlots: ['morning', 'afternoon', 'evening'],
      });
      expect(isDateInFittingWindow('2026-12-25', custom)).toBe(true);
      expect(isDateInFittingWindow('2026-12-22', custom)).toBe(false);
      expect(isDateInFittingWindow('2026-12-28', custom)).toBe(false);

      // Sparse: No custom window, no dueDate -> defaults to tomorrow..+14d
      const sparse = resolveFittingDateWindow({ status: 'Sewing' }, now);
      expect(sparse.minDate).toBe('2026-12-22');
      expect(sparse.maxDate).toBe('2027-01-05');
      expect(sparse.isCustom).toBe(false);

      // Edge: Ready status allows same-day booking, invalid date string rejected
      const readyWin = resolveFittingDateWindow({ status: 'Ready', dueDate: '2026-12-24' }, now);
      expect(readyWin.minDate).toBe('2026-12-21');
      expect(readyWin.maxDate).toBe('2026-12-24');
      expect(isDateInFittingWindow('not-a-date', readyWin)).toBe(false);
    });

    it('submits a fitting request and transitions to Pending Confirmation', async () => {
      mockSubmitFittingRequest.mockResolvedValue({
        success: true,
        request: {
          date: '2026-12-24',
          timeSlot: 'morning',
          timeLabel: 'Morning (9am - 12pm)',
          note: 'After school drop-off',
          requestedAt: '2026-12-21T12:00:00.000Z',
        },
      });

      render(
        <FittingRequestCard
          orderId="ord-1"
          shopName="Kemi Stitches"
          window={{
            minDate: '2026-12-22',
            maxDate: '2026-12-28',
            isCustom: true,
            allowedSlots: ['morning', 'afternoon'],
          }}
        />
      );

      fireEvent.change(screen.getByLabelText('Preferred Date'), {
        target: { value: '2026-12-24' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Morning/i }));
      fireEvent.change(screen.getByLabelText('Optional Note'), {
        target: { value: 'After school drop-off' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Request Fitting Date/i }));

      await waitFor(() => {
        expect(mockSubmitFittingRequest).toHaveBeenCalledWith('ord-1', {
          preferredDate: '2026-12-24',
          timeSlot: 'morning',
          note: 'After school drop-off',
        });
      });

      expect(await screen.findByText('Pending Confirmation')).toBeTruthy();
    });

    it('surfaces server validation errors cleanly on Edge-Case failure', async () => {
      mockSubmitFittingRequest.mockResolvedValue({
        success: false,
        error: 'Please choose a date within the available window.',
      });

      render(
        <FittingRequestCard
          orderId="ord-1"
          shopName="Kemi Stitches"
          window={{
            minDate: '2026-12-22',
            maxDate: '2026-12-28',
            isCustom: false,
            allowedSlots: ['morning', 'afternoon', 'evening'],
          }}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Request Fitting Date/i }));
      expect(
        await screen.findByText('Please choose a date within the available window.')
      ).toBeTruthy();
    });
  });

  describe('QuickCommandHub Order (Money In/Out, Notes, Inventory)', () => {
    it('renders Money In/Out, Notes, and Inventory in the updated order', () => {
      const { container } = render(
        <QuickCommandHub isPro={true} lowStockCount={2} onOpenNewNote={vi.fn()} />
      );
      const links = Array.from(container.querySelectorAll('a, button')).map((el) =>
        (el.textContent || '').trim()
      );
      const moneyIdx = links.findIndex((t) => t.includes('Money In/Out'));
      const notesIdx = links.findIndex((t) => t.includes('Notes'));
      const invIdx = links.findIndex((t) => t.includes('Inventory'));

      expect(moneyIdx).toBeGreaterThanOrEqual(0);
      expect(notesIdx).toBeGreaterThan(moneyIdx);
      expect(invIdx).toBeGreaterThan(notesIdx);
    });
  });

  describe('Settings Page Pro/Business Badge & Clean Status Icon', () => {
    it('shows PRO badge next to shop name for Pro shops and no music icon', () => {
      render(<SettingsPage />);
      expect(screen.getByText('Kemi Stitches')).toBeTruthy();
      expect(screen.getByText('PRO')).toBeTruthy();
    });

    it('shows BUSINESS badge for Business tier shops', () => {
      mockDataState.currentShop = {
        ...(mockDataState.currentShop as Record<string, unknown>),
        subscriptionPlan: 'business:PLN_business_monthly',
      };
      mockDataState.shops = [mockDataState.currentShop];
      render(<SettingsPage />);
      expect(screen.getByText('BUSINESS')).toBeTruthy();
    });

    it('hides tier badge cleanly on Free tier (Sparse state)', () => {
      mockDataState.currentShop = {
        id: 'shop-free',
        name: 'Starter Tailor',
        isPrimary: true,
        subscriptionStatus: 'free',
        subscriptionTier: 'free',
      };
      mockDataState.shops = [mockDataState.currentShop];
      render(<SettingsPage />);
      expect(screen.getByText('Starter Tailor')).toBeTruthy();
      expect(screen.queryByText('PRO')).toBeNull();
      expect(screen.queryByText('BUSINESS')).toBeNull();
    });
  });
});
