/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { mapLoginError } from '@/lib/authErrors';

const mockPush = vi.fn();
const mockLogin = vi.fn();
const mockSignInWithGoogle = vi.fn();
const mockResend = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    login: (...args: unknown[]) => mockLogin(...args),
    signInWithGoogle: () => mockSignInWithGoogle(),
  }),
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: {
      resend: (...args: unknown[]) => mockResend(...args),
    },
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

import LoginPage from '@/app/(auth)/login/page';

describe('LoginPage intuitive error mapping & resend confirmation flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('Rich State: email_not_confirmed shows clear verification prompt and working Resend confirmation email button', async () => {
    mockLogin.mockRejectedValueOnce({
      code: 'email_not_confirmed',
      message: 'Email not confirmed',
    });
    mockResend.mockResolvedValueOnce({ error: null });

    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText(/Email/i), {
      target: { value: 'tailor@mystitchbooks.com' },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'Secret123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Log in/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain(
        'Please verify your email address first'
      );
    });

    const resendBtn = screen.getByRole('button', { name: /Resend confirmation email/i });
    fireEvent.click(resendBtn);

    await waitFor(() => {
      expect(mockResend).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'signup',
          email: 'tailor@mystitchbooks.com',
        })
      );
      expect(screen.getByRole('alert').textContent).toContain(
        'Confirmation email resent to tailor@mystitchbooks.com'
      );
    });
  });

  it('Sparse State: invalid_credentials shows clear incorrect email/password message without resend button', async () => {
    mockLogin.mockRejectedValueOnce({
      code: 'invalid_credentials',
      message: 'Invalid login credentials',
    });

    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText(/Email/i), {
      target: { value: 'tailor@mystitchbooks.com' },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'WrongPass1!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Log in/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain(
        'Incorrect email or password'
      );
    });
    expect(screen.queryByRole('button', { name: /Resend confirmation email/i })).toBeNull();
  });

  it('Edge-Case State: maps rate limit, captcha, disabled account, and unknown errors cleanly', () => {
    expect(mapLoginError({ code: 'over_request_rate_limit' }).message).toContain(
      'Too many attempts'
    );
    expect(mapLoginError({ code: 'captcha_failed' }).message).toContain(
      'Security verification failed'
    );
    expect(mapLoginError({ code: 'user_banned' }).message).toContain(
      'disabled'
    );
    expect(mapLoginError(null).message).toContain('Could not sign you in right now');
  });

  it('Edge-Case State: displays expired-link alert when redirected to /login?error=confirmation_failed', async () => {
    window.history.replaceState({}, '', '/login?error=confirmation_failed');

    render(<LoginPage />);

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain(
        'That email link has expired or was already used'
      );
    });
    expect(window.location.search).toBe('');
  });
});

