/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import type { Shop, User } from '@/lib/types';

let mockPathname = '/settings/studio';
const mockLogout = vi.fn();
const mockSetPreference = vi.fn();

vi.mock('server-only', () => ({}));

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

let mockAuthState: {
  user: Partial<User> | null;
  isOwner: boolean;
  logout: typeof mockLogout;
};

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

let mockDataState: {
  currentShop: Partial<Shop> | null;
  staffMembers: User[];
};

vi.mock('@/contexts/DataContext', () => ({
  useData: () => mockDataState,
}));

vi.mock('@/contexts/ThemeContext', () => ({
  useTheme: () => ({
    preference: 'light',
    setPreference: mockSetPreference,
  }),
}));

vi.mock('@/components/ui/InviteColleaguesModal/InviteColleaguesModal', () => ({
  default: ({ isOpen, shopName }: { isOpen: boolean; shopName?: string }) =>
    isOpen ? <div data-testid="invite-modal">Invite for {shopName}</div> : null,
}));

import SettingsLayout from '@/app/(app)/settings/layout';

describe('SettingsLayout — Desktop Option C Grouped Sidebar & Keyword Filter', () => {
  beforeEach(() => {
    mockPathname = '/settings/studio';
    mockLogout.mockReset();
    mockSetPreference.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders Workshop Identity Card, grouped nav, keyword filter, theme switcher, and modals (Rich Owner state)', () => {
    mockAuthState = {
      user: { uid: 'owner-1', name: 'Chief Tailor', email: 'chief@crown.test', role: 'OrgAdmin' },
      isOwner: true,
      logout: mockLogout,
    };
    mockDataState = {
      currentShop: {
        id: 'shop-1',
        name: 'Crown Stitches',
        slug: 'crown-stitches',
        businessMode: 'bespoke',
        subscriptionStatus: 'active',
        referralCode: 'CROWN10',
      },
      staffMembers: [
        { uid: 's1', name: 'Tunde', role: 'Staff', active: true } as User,
        { uid: 's2', name: 'Sade', role: 'Staff', active: true } as User,
      ],
    };

    render(
      <SettingsLayout>
        <div data-testid="settings-child">Studio Form</div>
      </SettingsLayout>
    );

    const sidebar = screen.getByLabelText('Settings navigation');
    expect(within(sidebar).getByText('Crown Stitches')).toBeTruthy();
    expect(within(sidebar).getByText('@crown-stitches')).toBeTruthy();
    expect(within(sidebar).getByText('Pro')).toBeTruthy();
    expect(within(sidebar).getByRole('link', { name: /View Storefront/i })).toBeTruthy();
    expect(within(sidebar).getByText('Workshop')).toBeTruthy();
    expect(within(sidebar).getByText('Team & Operations')).toBeTruthy();
    expect(within(sidebar).getByText('Account & Billing')).toBeTruthy();

    // Desktop section header matches active route
    expect(screen.getByRole('heading', { level: 1, name: 'Your Studio' })).toBeTruthy();
    expect(screen.getByTestId('settings-child')).toBeTruthy();

    // Option C keyword filter: typing "whatsapp" finds Messages & Templates
    const searchInput = within(sidebar).getByLabelText('Find a setting');
    fireEvent.change(searchInput, { target: { value: 'whatsapp' } });
    expect(within(sidebar).getByText('Messages & Templates')).toBeTruthy();
    expect(within(sidebar).queryByText('Billing & Subscription')).toBeNull();

    // Empty filter state + Clear search button
    fireEvent.change(searchInput, { target: { value: 'zzzz-none' } });
    expect(within(sidebar).getByText(/No settings match/i)).toBeTruthy();
    fireEvent.click(within(sidebar).getByRole('button', { name: /Clear search/i }));
    expect(within(sidebar).getByText('Billing & Subscription')).toBeTruthy();

    // Appearance switcher updates theme preference
    fireEvent.click(within(sidebar).getByRole('radio', { name: /Dark/i }));
    expect(mockSetPreference).toHaveBeenCalledWith('dark');

    // Invite Colleagues modal & Logout confirm dialog
    fireEvent.click(within(sidebar).getByRole('button', { name: /Invite Colleagues/i }));
    expect(screen.getByTestId('invite-modal')).toBeTruthy();

    fireEvent.click(within(sidebar).getByRole('button', { name: /Log Out/i }));
    expect(screen.getByText('Log out of MyStitchBook?')).toBeTruthy();
  });

  it('renders cleanly with sparse/minimal shop data (Sparse state)', () => {
    mockAuthState = {
      user: { uid: 'owner-2', name: 'New Owner', role: 'OrgAdmin' },
      isOwner: true,
      logout: mockLogout,
    };
    mockDataState = {
      currentShop: null,
      staffMembers: [],
    };

    render(
      <SettingsLayout>
        <div>Sparse Child</div>
      </SettingsLayout>
    );

    const sidebar = screen.getByLabelText('Settings navigation');
    expect(within(sidebar).getByText('My Workshop')).toBeTruthy();
    expect(within(sidebar).getByText('Free')).toBeTruthy();
    expect(within(sidebar).queryByRole('link', { name: /View Storefront/i })).toBeNull();
  });

  it('restricts navigation to Account & Login for non-owner Staff role (Edge-Case state)', () => {
    mockPathname = '/settings/account';
    mockAuthState = {
      user: { uid: 'staff-1', name: 'Tunde Cutter', email: 'tunde@crown.test', role: 'Staff' },
      isOwner: false,
      logout: mockLogout,
    };
    mockDataState = {
      currentShop: { id: 'shop-1', name: 'Crown Stitches', slug: 'crown-stitches', businessMode: 'bespoke' },
      staffMembers: [],
    };

    render(
      <SettingsLayout>
        <div>Account Form</div>
      </SettingsLayout>
    );

    const sidebar = screen.getByLabelText('Settings navigation');
    expect(within(sidebar).getByText('Account & Login')).toBeTruthy();
    expect(within(sidebar).queryByText('Your Studio')).toBeNull();
    expect(within(sidebar).queryByText('Billing & Subscription')).toBeNull();
    expect(within(sidebar).queryByRole('button', { name: /Invite Colleagues/i })).toBeNull();
  });
});
