/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { formatUserFriendlyError } from '@/lib/supabaseErrors';
import { ToastProvider, useToast } from '@/contexts/ToastContext';

const mockResetPassword = vi.fn();

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    resetPassword: (...args: unknown[]) => mockResetPassword(...args),
  }),
}));

vi.mock('@/components/ui/BrandIcon/BrandIcon', () => ({
  default: () => <div data-testid="brand-icon" />,
}));

vi.mock('@/components/ui/BrandWordmark/BrandWordmark', () => ({
  default: () => <span>MyStitchBook</span>,
}));

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span>{name}</span>,
}));

import ForgotPasswordPage from '@/app/(auth)/forgot-password/page';

function ToastTriggerHarness() {
  const { showToast } = useToast();
  return (
    <div>
      <button
        type="button"
        onClick={() =>
          showToast('new row violates row-level security policy for table "orders"', 'error')
        }
      >
        Trigger RLS Error
      </button>
      <button
        type="button"
        onClick={() => showToast('Order saved successfully', 'success')}
      >
        Trigger Success
      </button>
    </div>
  );
}

describe('App-wide Supabase user-friendly error translation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('Rich State: translates Supabase Auth, Postgres, Storage, and Network errors into clear user guidance', () => {
    // Auth
    expect(formatUserFriendlyError({ code: 'email_not_confirmed' })).toContain('verify your email');
    expect(formatUserFriendlyError({ code: 'invalid_credentials' })).toContain('Incorrect email or password');
    expect(formatUserFriendlyError({ code: 'user_already_exists' })).toContain('already exists');
    expect(formatUserFriendlyError({ code: 'over_email_send_rate_limit' })).toContain('wait a minute');
    expect(formatUserFriendlyError({ code: 'same_password' })).toContain('different from your current password');
    expect(formatUserFriendlyError({ message: 'JWT expired' })).toContain('expired');

    // Postgres / PostgREST
    expect(
      formatUserFriendlyError({
        code: '23505',
        message: 'duplicate key value violates unique constraint "shops_slug_key"',
      })
    ).toContain('public web link is already taken');
    expect(
      formatUserFriendlyError({
        code: '23505',
        message: 'duplicate key value violates unique constraint "profiles_email_key"',
      })
    ).toContain('email address is already in use');
    expect(formatUserFriendlyError({ code: '23503', message: 'violates foreign key constraint' })).toContain(
      'linked to existing workshop records'
    );
    expect(formatUserFriendlyError({ code: '23502', message: 'null value in column "name"' })).toContain(
      'required details are missing'
    );
    expect(formatUserFriendlyError({ code: '22P02', message: 'invalid input syntax for type uuid' })).toContain(
      'invalid format'
    );
    expect(formatUserFriendlyError({ code: '42501', message: 'permission denied for table orders' })).toContain(
      'do not have permission'
    );
    expect(formatUserFriendlyError({ code: 'PGRST116' })).toContain('could not find that record');
    expect(formatUserFriendlyError({ code: '57014' })).toContain('longer than expected');

    // Storage
    expect(formatUserFriendlyError({ message: 'The object exceeded the maximum allowed size' })).toContain(
      'file is too large'
    );
    expect(formatUserFriendlyError({ message: 'mime type image/heic is not supported' })).toContain(
      'format is not supported'
    );

    // Network
    expect(formatUserFriendlyError(new Error('Failed to fetch'))).toContain('internet connection');
  });

  it('Sparse State: preserves clean domain/application error messages untouched and uses fallback on empty/internal errors', () => {
    expect(formatUserFriendlyError('Only the Owner can add staff')).toBe('Only the Owner can add staff');
    expect(formatUserFriendlyError(new Error('Adding staff requires a premium subscription.'))).toBe(
      'Adding staff requires a premium subscription.'
    );
    expect(formatUserFriendlyError('', 'Custom fallback')).toBe('Custom fallback');
    expect(formatUserFriendlyError(null, 'Custom fallback')).toBe('Custom fallback');
    expect(formatUserFriendlyError('Internal Server Error', 'Custom fallback')).toBe('Custom fallback');
  });

  it('Edge-Case Component Mount: ToastProvider auto-sanitizes raw Postgres RLS errors while preserving success toasts', async () => {
    render(
      <ToastProvider>
        <ToastTriggerHarness />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger RLS Error' }));
    await waitFor(() => {
      expect(screen.getByText(/You do not have permission to perform this action/i)).toBeTruthy();
    });
    expect(screen.queryByText(/row-level security/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Trigger Success' }));
    await waitFor(() => {
      expect(screen.getByText('Order saved successfully')).toBeTruthy();
    });
  });

  it('Component Mount: ForgotPasswordPage surfaces rate-limit guidance instead of generic error', async () => {
    mockResetPassword.mockRejectedValueOnce(
      new Error('For security purposes, you can only request this after 45 seconds.')
    );

    render(<ForgotPasswordPage />);

    fireEvent.change(screen.getByLabelText(/Email/i), {
      target: { value: 'owner@mystitchbooks.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send Reset Link/i }));

    await waitFor(() => {
      expect(screen.getByText(/Too many attempts — please wait a minute/i)).toBeTruthy();
    });
  });
});
