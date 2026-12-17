/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import type { User } from '@/lib/types';

const mockPush = vi.fn();
const mockShowToast = vi.fn();
const mockAddStaff = vi.fn();
const mockUpdateStaff = vi.fn();
const mockResendInvite = vi.fn();
const mockGetPendingStaffInviteIds = vi.fn();
const mockResetStaffPassword = vi.fn();
const mockGetOrderPayments = vi.fn();
const mockAddPayment = vi.fn();
const mockDeletePaymentAction = vi.fn();

let mockIsDesktop = true;
let mockSubscriptionPlan: 'free' | 'pro' | 'business' = 'pro';
let mockStaffMembers: User[] = [];

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: {
      uid: 'owner-1',
      name: 'Master Tailor',
      role: 'OrgAdmin',
      email: 'owner@gmail.com',
      active: true,
    },
    isOwner: true,
  }),
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    currentShop: {
      id: 'shop-1',
      name: 'Baan Fashion House',
      isPrimary: true,
      subscriptionStatus: mockSubscriptionPlan === 'free' ? 'free' : 'active',
      subscriptionPlan: mockSubscriptionPlan,
      currency: 'NGN',
    },
    shops: [
      {
        id: 'shop-1',
        name: 'Baan Fashion House',
        isPrimary: true,
        subscriptionStatus: mockSubscriptionPlan === 'free' ? 'free' : 'active',
        subscriptionPlan: mockSubscriptionPlan,
        currency: 'NGN',
      },
    ],
    staffMembers: mockStaffMembers,
    orders: [],
    isLoaded: true,
    addStaff: (...args: unknown[]) => mockAddStaff(...args),
    updateStaff: (...args: unknown[]) => mockUpdateStaff(...args),
  }),
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/lib/hooks/useIsDesktop', () => ({
  useIsDesktop: () => mockIsDesktop,
}));

vi.mock('@/app/actions', () => ({
  resetStaffPasswordAction: (...args: unknown[]) => mockResetStaffPassword(...args),
  toggleOrderReminderMuteAction: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/app/actions/order_payments', () => ({
  getOrderPayments: (...args: unknown[]) => mockGetOrderPayments(...args),
  addPayment: (...args: unknown[]) => mockAddPayment(...args),
  deletePaymentAction: (...args: unknown[]) => mockDeletePaymentAction(...args),
}));

vi.mock('@/app/actions/customers', () => ({
  updateCustomerWallet: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/app/auth-actions', () => ({
  resendStaffInviteAction: (...args: unknown[]) => mockResendInvite(...args),
  getPendingStaffInviteIdsAction: (...args: unknown[]) => mockGetPendingStaffInviteIds(...args),
}));

vi.mock('@/components/layout/PageLayout/PageLayout', () => ({
  default: ({ header, children }: { header?: React.ReactNode; children: React.ReactNode }) => (
    <div>
      {header}
      {children}
    </div>
  ),
}));

vi.mock('@/components/layout/TopBar/TopBar', () => ({
  default: ({ title, rightAction }: { title: string; rightAction?: React.ReactNode }) => (
    <header>
      <span>{title}</span>
      {rightAction}
    </header>
  ),
}));

vi.mock('@/components/ui/BottomSheet/BottomSheet', () => ({
  default: ({ isOpen, title, children }: { isOpen: boolean; title?: string; children: React.ReactNode }) =>
    isOpen ? (
      <div data-testid="bottom-sheet">
        <h2>{title}</h2>
        {children}
      </div>
    ) : null,
}));

vi.mock('@/components/ui/ConfirmDialog/ConfirmDialog', () => ({
  default: () => null,
}));

vi.mock('@/app/(app)/settings/staff/_components/RunPayrollSheet', () => ({
  default: () => null,
}));

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span>{name}</span>,
}));

import StaffSettingsPage from '@/app/(app)/settings/staff/page';
import StaffRolesGuideModal from '@/app/(app)/settings/staff/_components/StaffRolesGuideModal';
import OrderPayments from '@/app/(app)/production/[orderId]/_components/OrderPayments';

describe('Staff Management & Front Desk Payment Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsDesktop = true;
    mockSubscriptionPlan = 'pro';
    mockGetPendingStaffInviteIds.mockResolvedValue({ pendingIds: [] });
    mockGetOrderPayments.mockResolvedValue({
      data: [
        {
          id: 'pay-1',
          orderId: 'order-1',
          amount: 50000,
          method: 'transfer',
          note: 'Deposit',
          createdAt: '2026-05-01T10:00:00Z',
        },
      ],
      error: null,
    });
    mockAddPayment.mockResolvedValue({
      data: {
        id: 'pay-2',
        orderId: 'order-1',
        amount: 20000,
        method: 'transfer',
        createdAt: '2026-05-02T10:00:00Z',
      },
      error: null,
    });
    mockStaffMembers = [
      {
        uid: 'owner-1',
        shopId: 'shop-1',
        orgId: 'org-1',
        name: 'Master Tailor',
        email: 'owner@gmail.com',
        role: 'OrgAdmin',
        active: true,
        createdAt: '2026-01-01T00:00:00Z',
      },
      {
        uid: 'staff-1',
        shopId: 'shop-1',
        orgId: 'org-1',
        name: 'Chioma Eze',
        email: 'chioma.eze@gmail.com',
        role: 'Staff',
        craftRole: 'general',
        active: true,
        createdAt: '2026-01-02T00:00:00Z',
      },
    ];
  });

  afterEach(() => {
    cleanup();
  });

  it('Rich State (Pro Desktop): uses Gmail placeholder, gates Business roles in Add & Edit, allows role updates anytime, and protects Owner self-deactivation', async () => {
    mockUpdateStaff.mockResolvedValueOnce(undefined);

    render(<StaffSettingsPage />);

    // Desktop header & Pro seat counter
    expect(screen.getByText('Staff & Tailors')).toBeTruthy();
    expect(screen.getByTestId('pro-seat-counter')).toBeTruthy();

    // Open Invite Team Member sheet and verify Gmail placeholder + Pro gating
    fireEvent.click(screen.getByRole('button', { name: /Register employee/i }));
    const emailInput = screen.getByLabelText(/Email Address/i) as HTMLInputElement;
    expect(emailInput.placeholder).toBe('e.g. chioma.eze@gmail.com');
    expect(screen.queryByLabelText(/App Access Level/i)).toBeNull();
    expect(screen.getByText(/Pro Access: Workshop Staff/i)).toBeTruthy();

    // Close Invite sheet by re-mounting clean for Edit check
    cleanup();
    render(<StaffSettingsPage />);

    // Owner clicking own account should NOT see Deactivate or Resend Invite
    fireEvent.click(screen.getByText('Master Tailor'));
    expect(screen.queryByRole('button', { name: /Deactivate/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Resend Invite Email/i })).toBeNull();

    // Close and open staff member to edit role anytime on Pro
    cleanup();
    render(<StaffSettingsPage />);
    fireEvent.click(screen.getByText('Chioma Eze'));
    fireEvent.click(screen.getByRole('button', { name: /Edit Details & Role/i }));

    // Pro owner must NOT see Business-only Accountant/BranchManager select
    expect(screen.queryByLabelText(/App Access Level/i)).toBeNull();
    expect(screen.getByText(/App Access Level: Workshop Staff \(Pro\)/i)).toBeTruthy();

    // Owner updates floor role to Front Desk
    fireEvent.change(screen.getByLabelText(/Workshop Floor Role/i), {
      target: { value: 'front_desk' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => {
      expect(mockUpdateStaff).toHaveBeenCalledWith('staff-1', {
        name: 'Chioma Eze',
        role: 'Staff',
        craftRole: 'front_desk',
      });
    });
  });

  it('Sparse State (Zero Staff): renders EmptyState with working Invite Team Member action', () => {
    mockStaffMembers = [];
    mockIsDesktop = false;

    render(<StaffSettingsPage />);

    expect(screen.getByText('No staff yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Invite Team Member/i }));
    expect(screen.getByRole('heading', { name: 'Invite Team Member' })).toBeTruthy();
    expect(screen.getByPlaceholderText('e.g. chioma.eze@gmail.com')).toBeTruthy();
  });

  it('Edge-Case State: catches invalid email, duplicate email, blank edit name, and surfaces server error messages', async () => {
    render(<StaffSettingsPage />);

    fireEvent.click(screen.getByRole('button', { name: /Register employee/i }));

    // Invalid email
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Kemi Ade' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'not-an-email' } });
    fireEvent.click(screen.getByRole('button', { name: /Send Invite Email/i }));
    expect(screen.getByRole('alert').textContent).toContain('valid email address');
    expect(mockAddStaff).not.toHaveBeenCalled();

    // Duplicate email already on team
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'CHIOMA.EZE@gmail.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send Invite Email/i }));
    expect(screen.getByRole('alert').textContent).toContain('already on your team');
    expect(mockAddStaff).not.toHaveBeenCalled();

    // Edit staff with blank name and then server rejection
    cleanup();
    mockUpdateStaff.mockRejectedValueOnce(new Error('Plan limit reached on server'));
    render(<StaffSettingsPage />);
    fireEvent.click(screen.getByText('Chioma Eze'));
    fireEvent.click(screen.getByRole('button', { name: /Edit Details & Role/i }));

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(screen.getByRole('alert').textContent).toContain('Full name is required');
    expect(mockUpdateStaff).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Chioma Updated' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalledWith('Plan limit reached on server', 'error');
    });
  });

  it('StaffRolesGuideModal: clearly differentiates Pro vs Business tiers and documents Front Desk payment access', () => {
    render(<StaffRolesGuideModal isOpen onClose={vi.fn()} isBusiness={false} />);

    expect(screen.getByText(/Your Pro plan includes up to 3 staff/i)).toBeTruthy();
    expect(screen.getByText('Included on Pro')).toBeTruthy();
    expect(screen.getAllByText('Business Plan').length).toBeGreaterThanOrEqual(2);

    // Switch to Workshop Floor Roles tab
    fireEvent.click(screen.getByRole('tab', { name: /Workshop Floor Roles/i }));
    expect(screen.getByText(/Front Desk \/ Shop Assistant/i)).toBeTruthy();
    expect(screen.getByText(/logs incoming deposits\/balances on orders anytime/i)).toBeTruthy();
  });

  it('OrderPayments: allows Front Desk (canVoidPayments=false) to record payments while hiding Void button', async () => {
    const onPaymentAdded = vi.fn();

    const { rerender } = render(
      <OrderPayments
        orderId="order-1"
        customerId="cust-1"
        walletBalance={0}
        totalBill={120000}
        initialAmountPaid={50000}
        currency="NGN"
        defaultOpen
        canVoidPayments={false}
        onPaymentAdded={onPaymentAdded}
      />
    );

    await waitFor(() => {
      expect(mockGetOrderPayments).toHaveBeenCalledWith('order-1');
    });

    // Front Desk cannot void payments
    expect(screen.queryByRole('button', { name: /Void/i })).toBeNull();
    expect(screen.queryByTitle(/Void mistyped payment/i)).toBeNull();

    // Front Desk CAN record a payment
    const amountInput = screen.getByLabelText(/Amount/i);
    fireEvent.change(amountInput, { target: { value: '20000' } });
    fireEvent.click(screen.getByRole('button', { name: /Log Payment/i }));

    await waitFor(() => {
      expect(mockAddPayment).toHaveBeenCalledWith(
        'order-1',
        20000,
        'transfer',
        '',
        expect.any(String)
      );
      expect(onPaymentAdded).toHaveBeenCalledWith(70000);
    });

    // Owner/Accountant (canVoidPayments=true) CAN see Void button
    rerender(
      <OrderPayments
        orderId="order-1"
        customerId="cust-1"
        walletBalance={0}
        totalBill={120000}
        initialAmountPaid={50000}
        currency="NGN"
        defaultOpen
        canVoidPayments
        onPaymentAdded={onPaymentAdded}
      />
    );
    expect(screen.getAllByTitle(/Void mistyped payment/i)).toHaveLength(2);
  });
});
