/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import SignupPage from '@/app/(auth)/signup/page';
import AccountSettingsPage from '@/app/(app)/settings/account/page';

const mockPush = vi.fn();
const mockReplace = vi.fn();
const mockSignup = vi.fn();
const mockRefreshProfile = vi.fn().mockResolvedValue(undefined);
const mockShowToast = vi.fn();
const mockUpdateMarketingConsent = vi.fn();

let mockAuthUser: {
  uid: string;
  name: string;
  email: string;
  role: 'OrgAdmin' | 'Staff';
  marketingOptIn?: boolean;
} = {
  uid: 'owner-1',
  name: 'Ada Owner',
  email: 'ada@workshop.ng',
  role: 'OrgAdmin',
  marketingOptIn: false,
};

vi.mock('server-only', () => ({}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => '/signup',
}));

vi.mock('@/lib/hooks/useIsDesktop', () => ({
  useIsDesktop: () => true,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: mockAuthUser,
    signup: (...args: unknown[]) => mockSignup(...args),
    signInWithGoogle: vi.fn(),
    updateAvatar: vi.fn(),
    refreshProfile: mockRefreshProfile,
    logout: vi.fn(),
  }),
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    currentShop: { id: 'shop-1', name: 'Lagos Bespoke House' },
  }),
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/app/auth-actions', () => ({
  leaveWorkshopForOwnShopAction: vi.fn().mockResolvedValue({}),
  updateMarketingConsentAction: (...args: unknown[]) => mockUpdateMarketingConsent(...args),
}));

vi.mock('@/app/(app)/settings/_components/PushNotificationToggle', () => ({
  default: () => null,
}));

vi.mock('@/app/(app)/settings/_components/NotificationPreferencesCard', () => ({
  default: () => null,
}));

vi.mock('@/components/settings/AccountDangerZone', () => ({
  ExportDataButton: () => null,
  AccountDangerZone: () => null,
}));

describe('Marketing Email Consent (Signup & Account Settings)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSignup.mockResolvedValue({ needsEmailConfirmation: true });
    mockUpdateMarketingConsent.mockResolvedValue({
      success: true,
      marketingOptIn: true,
      marketingOptInAt: '2026-12-13T05:00:00.000Z',
    });
    mockAuthUser = {
      uid: 'owner-1',
      name: 'Ada Owner',
      email: 'ada@workshop.ng',
      role: 'OrgAdmin',
      marketingOptIn: false,
    };
  });

  afterEach(() => {
    cleanup();
  });

  it('Signup: requires 18+/Terms consent checkbox, leaves marketing opt-in unchecked by default, and allows opt-in false or true', async () => {
    const { unmount } = render(<SignupPage />);

    const termsCheckbox = screen.getByLabelText(/I confirm I am at least 18 years old/i) as HTMLInputElement;
    const checkbox = screen.getByLabelText(/Send me product updates/i) as HTMLInputElement;
    expect(termsCheckbox.checked).toBe(false);
    expect(checkbox.checked).toBe(false);

    fireEvent.change(screen.getByLabelText('Full Name'), { target: { value: 'Tunde Tailor' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'tunde@shop.ng' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'secret123' } });

    // Submitting without 18+/Terms checked is blocked
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));
    await waitFor(() => {
      expect(screen.getByText(/Please confirm you are 18\+/i)).toBeTruthy();
    });
    expect(mockSignup).not.toHaveBeenCalled();

    // Checking 18+/Terms allows signup with marketing opt-in false
    fireEvent.click(termsCheckbox);
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));

    await waitFor(() => {
      expect(mockSignup).toHaveBeenCalledWith('Tunde Tailor', 'tunde@shop.ng', 'secret123', false);
    });
    unmount();

    // Now test opting in explicitly
    mockSignup.mockClear();
    render(<SignupPage />);
    fireEvent.click(screen.getByLabelText(/I confirm I am at least 18 years old/i));
    const optInCheckbox = screen.getByLabelText(/Send me product updates/i) as HTMLInputElement;
    fireEvent.click(optInCheckbox);
    expect(optInCheckbox.checked).toBe(true);

    fireEvent.change(screen.getByLabelText('Full Name'), { target: { value: 'Chioma Stitch' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'chioma@shop.ng' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));

    await waitFor(() => {
      expect(mockSignup).toHaveBeenCalledWith('Chioma Stitch', 'chioma@shop.ng', 'secret123', true);
    });
  });

  it('Account Settings (Rich & Sparse): toggles marketing opt-in and opt-out cleanly', async () => {
    mockAuthUser = {
      uid: 'owner-1',
      name: 'Ada Owner',
      email: 'ada@workshop.ng',
      role: 'OrgAdmin',
      marketingOptIn: undefined,
    };

    const { unmount } = render(<AccountSettingsPage />);
    const toggle = screen.getByLabelText(/Receive product updates and tailoring tips by email/i) as HTMLInputElement;
    expect(toggle.checked).toBe(false);

    fireEvent.click(toggle);
    await waitFor(() => {
      expect(mockUpdateMarketingConsent).toHaveBeenCalledWith(true);
      expect(mockRefreshProfile).toHaveBeenCalledTimes(1);
    });
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.stringMatching(/Subscribed to MyStitchBook/i),
      'success'
    );
    unmount();

    // Rich opted-in user unsubscribing
    mockAuthUser = { ...mockAuthUser, marketingOptIn: true };
    mockUpdateMarketingConsent.mockResolvedValueOnce({
      success: true,
      marketingOptIn: false,
      marketingOptInAt: null,
    });
    render(<AccountSettingsPage />);
    const toggle2 = screen.getByLabelText(/Receive product updates and tailoring tips by email/i) as HTMLInputElement;
    expect(toggle2.checked).toBe(true);

    fireEvent.click(toggle2);
    await waitFor(() => {
      expect(mockUpdateMarketingConsent).toHaveBeenCalledWith(false);
    });
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.stringMatching(/Unsubscribed from product update emails/i),
      'success'
    );
  });

  it('Account Settings (Edge-Case): reverts toggle and shows error toast when server action fails', async () => {
    mockUpdateMarketingConsent.mockResolvedValueOnce({ error: 'Network error' });

    render(<AccountSettingsPage />);
    const toggle = screen.getByLabelText(/Receive product updates and tailoring tips by email/i) as HTMLInputElement;
    expect(toggle.checked).toBe(false);

    fireEvent.click(toggle);
    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalledWith('Network error', 'error');
    });
    expect(toggle.checked).toBe(false);
  });
});

