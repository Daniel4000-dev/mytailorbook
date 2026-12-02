/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const mockReplace = vi.fn();
const mockPush = vi.fn();
const mockShowToast = vi.fn();
const mockRefreshProfile = vi.fn();
const mockLogout = vi.fn();
const mockLeaveWorkshop = vi.fn();

let mockAuthState = {
  user: {
    uid: 'staff-1',
    name: 'Tunde Bello',
    email: 'tunde@workshop.ng',
    role: 'Staff' as 'OrgAdmin' | 'BranchManager' | 'Accountant' | 'Staff',
    shopId: 'shop-1',
    orgId: 'org-1',
    active: false,
    createdAt: '2026-01-01T00:00:00Z',
  } as {
    uid: string;
    name: string;
    email: string;
    role: 'OrgAdmin' | 'BranchManager' | 'Accountant' | 'Staff';
    shopId: string;
    orgId: string;
    active: boolean;
    avatarUrl?: string;
    createdAt: string;
  } | null,
  isOwner: false,
  updateAvatar: vi.fn(),
  refreshProfile: () => mockRefreshProfile(),
  logout: () => mockLogout(),
};

let mockCurrentShop: { id: string; name: string } | null = {
  id: 'shop-1',
  name: 'Baan Fashion House',
};

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace, push: mockPush }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({ currentShop: mockCurrentShop }),
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/lib/hooks/useIsDesktop', () => ({
  useIsDesktop: () => false,
}));

vi.mock('@/app/auth-actions', () => ({
  leaveWorkshopForOwnShopAction: () => mockLeaveWorkshop(),
}));

vi.mock('@/components/layout/PageLayout/PageLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/components/layout/TopBar/TopBar', () => ({
  default: ({ title }: { title: string }) => <header>{title}</header>,
}));

vi.mock('@/components/settings/AccountDangerZone', () => ({
  ExportDataButton: () => <button type="button">Export</button>,
  AccountDangerZone: ({ isOwner }: { isOwner: boolean }) => (
    <div data-testid="danger-zone" data-is-owner={String(isOwner)} />
  ),
}));

vi.mock('@/app/(app)/settings/_components/PushNotificationToggle', () => ({
  default: () => <div />,
}));

vi.mock('@/app/(app)/settings/_components/NotificationPreferencesCard', () => ({
  default: () => <div />,
}));

import DeactivatedStaffScreen from '@/components/layout/DeactivatedStaffScreen/DeactivatedStaffScreen';
import AccountSettingsPage from '@/app/(app)/settings/account/page';

describe('Staff Lifecycle Phase 1 — Deactivated Lockout & Own-Shop Graduation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockCurrentShop = { id: 'shop-1', name: 'Baan Fashion House' };
    mockAuthState = {
      user: {
        uid: 'staff-1',
        name: 'Tunde Bello',
        email: 'tunde@workshop.ng',
        role: 'Staff',
        shopId: 'shop-1',
        orgId: 'org-1',
        active: false,
        createdAt: '2026-01-01T00:00:00Z',
      },
      isOwner: false,
      updateAvatar: vi.fn(),
      refreshProfile: () => mockRefreshProfile(),
      logout: () => mockLogout(),
    };
  });

  afterEach(() => {
    cleanup();
  });

  it('Rich Data State: DeactivatedStaffScreen locks out deactivated staff and graduates them to /onboarding on click', async () => {
    localStorage.setItem('mtb-swr-cache', '{"stale":true}');
    mockLeaveWorkshop.mockResolvedValue({});
    mockRefreshProfile.mockResolvedValue(undefined);

    render(<DeactivatedStaffScreen shopName="Baan Fashion House" />);

    expect(screen.getByTestId('deactivated-staff-screen')).toBeTruthy();
    expect(screen.getByText('Your access to Baan Fashion House has ended')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Start Your Own Workshop/i }));

    await waitFor(() => {
      expect(mockLeaveWorkshop).toHaveBeenCalledTimes(1);
      expect(mockRefreshProfile).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledWith('/onboarding');
    });
    expect(localStorage.getItem('mtb-swr-cache')).toBeNull();
  });

  it('Sparse Data State: DeactivatedStaffScreen renders cleanly with missing shop name and user name, and Log Out works', () => {
    mockAuthState.user = null;
    render(<DeactivatedStaffScreen />);

    expect(screen.getByText('Your team access has ended')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Log Out/i }));
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it('Edge-Case / Error State: DeactivatedStaffScreen surfaces server error toast and does not redirect on failure', async () => {
    mockLeaveWorkshop.mockResolvedValue({ error: 'Network error detaching profile' });

    render(<DeactivatedStaffScreen shopName="Baan Fashion House" />);
    fireEvent.click(screen.getByRole('button', { name: /Start Your Own Workshop/i }));

    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalledWith('Network error detaching profile', 'error');
    });
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('AccountSettingsPage: active BranchManager sees Leave Workshop graduation card and non-owner Danger Zone, while OrgAdmin does not', async () => {
    mockAuthState.user = {
      uid: 'bm-1',
      name: 'Chidi Manager',
      email: 'chidi@workshop.ng',
      role: 'BranchManager',
      shopId: 'shop-1',
      orgId: 'org-1',
      active: true,
      createdAt: '2026-01-01T00:00:00Z',
    };
    mockAuthState.isOwner = true;
    mockLeaveWorkshop.mockResolvedValue({});
    mockRefreshProfile.mockResolvedValue(undefined);

    const { rerender } = render(<AccountSettingsPage />);

    // BranchManager is NOT OrgAdmin, so they must see the graduation card and non-owner Danger Zone
    expect(screen.getByText('Start Your Own Workshop')).toBeTruthy();
    expect(screen.getByTestId('danger-zone').getAttribute('data-is-owner')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: /Leave Workshop & Open My Own Shop/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continue to Setup/i }));

    await waitFor(() => {
      expect(mockLeaveWorkshop).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledWith('/onboarding');
    });

    // OrgAdmin must NOT see the Leave Workshop card and MUST see owner Danger Zone
    mockAuthState.user = {
      ...mockAuthState.user,
      uid: 'owner-1',
      role: 'OrgAdmin',
    };
    rerender(<AccountSettingsPage />);
    expect(screen.queryByText('Start Your Own Workshop')).toBeNull();
    expect(screen.getByTestId('danger-zone').getAttribute('data-is-owner')).toBe('true');
  });
});
