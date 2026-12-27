/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const mockPush = vi.fn();
const mockShowToast = vi.fn();
const mockAddStaff = vi.fn();
const mockUpdateStaff = vi.fn();
const mockResendInvite = vi.fn();
const mockGetPendingStaffInviteIds = vi.fn();
const mockResetStaffPassword = vi.fn();
const mockGetSession = vi.fn();
const mockUpdateUser = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'owner-1', name: 'Master Tailor', role: 'OrgAdmin', email: 'owner@mystitchbooks.com' },
    isOwner: true,
  }),
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    currentShop: {
      id: 'shop-1',
      name: 'Baan Fashion House',
      isPrimary: true,
      subscriptionStatus: 'active',
      subscriptionPlan: 'business',
      currency: 'NGN',
    },
    shops: [
      {
        id: 'shop-1',
        name: 'Baan Fashion House',
        isPrimary: true,
        subscriptionStatus: 'active',
        subscriptionPlan: 'business',
        currency: 'NGN',
      },
    ],
    staffMembers: [
      {
        uid: 'staff-1',
        name: 'Chioma Eze',
        email: 'chioma@example.com',
        role: 'Staff',
        craftRole: 'tailor',
        active: true,
      },
    ],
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
  useIsDesktop: () => false,
}));

vi.mock('@/app/actions', () => ({
  resetStaffPasswordAction: (...args: unknown[]) => mockResetStaffPassword(...args),
}));

vi.mock('@/app/auth-actions', () => ({
  resendStaffInviteAction: (...args: unknown[]) => mockResendInvite(...args),
  getPendingStaffInviteIdsAction: (...args: unknown[]) => mockGetPendingStaffInviteIds(...args),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: {
      getSession: (...args: unknown[]) => mockGetSession(...args),
      updateUser: (...args: unknown[]) => mockUpdateUser(...args),
    },
  }),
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

vi.mock('@/app/(app)/settings/staff/_components/StaffRolesGuideModal', () => ({
  default: () => null,
}));

vi.mock('@/components/ui/BrandIcon/BrandIcon', () => ({
  default: () => <div />,
}));

vi.mock('@/components/ui/BrandWordmark/BrandWordmark', () => ({
  default: () => <span>MyStitchBook</span>,
}));

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span>{name}</span>,
}));

import StaffSettingsPage from '@/app/(app)/settings/staff/page';
import ResetPasswordPage from '@/app/(auth)/reset-password/page';

describe('Staff Email Verification Invite Flow (Option 1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetPendingStaffInviteIds.mockResolvedValue({ pendingIds: ['staff-1'] });
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'staff-1' } } } });
    window.history.replaceState({}, '', '/settings/staff');
  });

  afterEach(() => {
    cleanup();
  });

  it('Rich State: owner invites staff with Name + Email (no password required) and sees Invitation Sent confirmation', async () => {
    mockAddStaff.mockResolvedValueOnce(undefined);

    render(<StaffSettingsPage />);

    // Open Invite Team Member sheet
    fireEvent.click(screen.getByLabelText('Register employee'));

    // Temporary Password input must NOT exist anymore
    expect(screen.queryByLabelText(/Temporary Password/i)).toBeNull();

    fireEvent.change(screen.getByLabelText(/Full Name/i), {
      target: { value: 'Tunde Bello' },
    });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'TUNDE@example.com' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Send Invite Email/i }));

    await waitFor(() => {
      expect(mockAddStaff).toHaveBeenCalledWith(
        'Tunde Bello',
        'tunde@example.com',
        undefined,
        'Staff',
        'tailor'
      );
      expect(screen.getByTestId('staff-invited-confirmation')).toBeTruthy();
      expect(screen.getByText('tunde@example.com')).toBeTruthy();
    });
  });

  it('Sparse/Action State: owner can resend invite email for an existing staff member and surfaces already-verified error cleanly', async () => {
    mockResendInvite.mockResolvedValueOnce({
      error: 'This team member has already verified their email. Use Reset Password if they need help signing in.',
    });

    render(<StaffSettingsPage />);

    fireEvent.click(screen.getByText('Chioma Eze'));
    fireEvent.click(screen.getByRole('button', { name: /Resend Invite Email/i }));

    await waitFor(() => {
      expect(mockResendInvite).toHaveBeenCalledWith('staff-1');
      expect(mockShowToast).toHaveBeenCalledWith(
        expect.stringContaining('already verified their email'),
        'error'
      );
    });
  });

  it('Edge-Case State: invited staff landing on /reset-password?welcome=1 sees welcome password creation UI', () => {
    window.history.replaceState({}, '', '/reset-password?welcome=1');

    render(<ResetPasswordPage />);

    expect(
      screen.getByText(/Welcome to MyStitchBook\. Create your password to finish joining your workshop\./i)
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: /Create Password/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Back to Login/i })).toBeTruthy();
  });

  it('Edge-Case State: /reset-password with missing session shows expired-link notice and request-new-link exit', async () => {
    mockGetSession.mockResolvedValueOnce({ data: { session: null } });
    window.history.replaceState({}, '', '/reset-password');

    render(<ResetPasswordPage />);

    await waitFor(() => {
      expect(
        screen.getByText(/This password reset link has expired or was already used/i)
      ).toBeTruthy();
    });
    expect(screen.getByRole('link', { name: /Request a new password reset link/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Back to Login/i })).toBeTruthy();
  });

  it('Rich State: shows Pending Invite badge for unverified staff and hides Resend Invite for verified staff', async () => {
    mockGetPendingStaffInviteIds.mockResolvedValueOnce({ pendingIds: ['staff-1'] });

    const { unmount } = render(<StaffSettingsPage />);
    await waitFor(() => {
      expect(screen.getByText('Pending Invite')).toBeTruthy();
    });
    unmount();

    mockGetPendingStaffInviteIds.mockResolvedValueOnce({ pendingIds: [] });
    render(<StaffSettingsPage />);
    await waitFor(() => {
      expect(mockGetPendingStaffInviteIds).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByText('Pending Invite')).toBeNull();
    fireEvent.click(screen.getByText('Chioma Eze'));
    expect(screen.queryByRole('button', { name: /Resend Invite Email/i })).toBeNull();
    expect(screen.getByRole('button', { name: /Send Password Reset Email/i })).toBeTruthy();
  });

  it('Rich State: owner can invite an Accountant (hiding floor specialty) and Front Desk / Storekeeper specialties', async () => {
    mockAddStaff.mockResolvedValueOnce(undefined);

    render(<StaffSettingsPage />);
    fireEvent.click(screen.getByLabelText('Register employee'));

    // App Access Level is always visible (un-gated from multi-branch flag)
    const accessSelect = screen.getByLabelText(/App Access Level/i) as HTMLSelectElement;
    expect(accessSelect).toBeTruthy();

    // Workshop Specialty includes Front Desk and Storekeeper
    const specialtySelect = screen.getByLabelText(/Workshop Specialty/i) as HTMLSelectElement;
    expect(screen.getByRole('option', { name: /Front Desk \/ Client Coordinator/i })).toBeTruthy();
    expect(screen.getByRole('option', { name: /Storekeeper \/ Inventory/i })).toBeTruthy();

    // Switching to Accountant hides the Workshop Specialty selector automatically
    fireEvent.change(accessSelect, { target: { value: 'Accountant' } });
    expect(screen.queryByLabelText(/Workshop Specialty/i)).toBeNull();
    expect(specialtySelect.isConnected).toBe(false);

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Ngozi Okafor' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'ngozi@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Send Invite Email/i }));

    await waitFor(() => {
      expect(mockAddStaff).toHaveBeenCalledWith(
        'Ngozi Okafor',
        'ngozi@example.com',
        undefined,
        'Accountant',
        'general'
      );
    });
  });

  it('Rich/Error State: owner sends password reset email (no temp password UI) and edits staff role', async () => {
    mockResetStaffPassword.mockResolvedValueOnce({ sent: true, email: 'chioma@example.com' });
    mockUpdateStaff.mockResolvedValueOnce(undefined);

    render(<StaffSettingsPage />);

    // Send Password Reset Email flow
    fireEvent.click(screen.getByText('Chioma Eze'));
    fireEvent.click(screen.getByRole('button', { name: /Send Password Reset Email/i }));

    // Must not show any temporary password input
    expect(screen.queryByLabelText(/Custom password/i)).toBeNull();
    expect(screen.getByTestId('staff-reset-password-sheet')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Send Reset Email/i }));
    await waitFor(() => {
      expect(mockResetStaffPassword).toHaveBeenCalledWith('staff-1');
      expect(mockShowToast).toHaveBeenCalledWith(
        'Password reset email sent to chioma@example.com',
        'success'
      );
    });

    // Close and re-open to test Edit Details & Role
    fireEvent.click(screen.getByRole('button', { name: /^Done$/i }));
    fireEvent.click(screen.getByText('Chioma Eze'));
    fireEvent.click(screen.getByRole('button', { name: /Edit Details & Role/i }));

    fireEvent.change(screen.getByLabelText(/App Access Level/i), { target: { value: 'BranchManager' } });
    fireEvent.change(screen.getByLabelText(/Workshop Specialty/i), { target: { value: 'front_desk' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => {
      expect(mockUpdateStaff).toHaveBeenCalledWith('staff-1', {
        name: 'Chioma Eze',
        role: 'BranchManager',
        craftRole: 'front_desk',
      });
    });
  });
});
