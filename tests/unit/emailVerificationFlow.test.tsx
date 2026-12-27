import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { NextRequest } from 'next/server';
import SignupPage from '@/app/(auth)/signup/page';
import { GET as confirmGet } from '@/app/auth/confirm/route';
import { ROUTES } from '@/lib/routes';

const mockPush = vi.fn();
const mockSignup = vi.fn();
const mockSignInWithGoogle = vi.fn();
const mockClientResend = vi.fn();
const mockServerVerifyOtp = vi.fn();
const mockServerExchangeCode = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn() }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    signup: mockSignup,
    signInWithGoogle: mockSignInWithGoogle,
  }),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: {
      resend: mockClientResend,
    },
  }),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      verifyOtp: mockServerVerifyOtp,
      exchangeCodeForSession: mockServerExchangeCode,
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: null }),
        }),
      }),
    }),
  }),
}));

describe('Email Verification Flow Integration Suite (Rich, Sparse, Edge-Case)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('Rich state: Signup shows Check your email screen and Resend confirmation button triggers cooldown', async () => {
    mockSignup.mockResolvedValue({ needsEmailConfirmation: true });
    mockClientResend.mockResolvedValue({ error: null });

    render(<SignupPage />);

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Adaeze Tailor' } });
    fireEvent.change(screen.getByLabelText(/^Email$/i), { target: { value: 'adaeze@workshop.ng' } });
    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: 'StrongPass123!' } });
    fireEvent.change(screen.getByLabelText(/^Confirm Password$/i), { target: { value: 'StrongPass123!' } });
    fireEvent.click(screen.getByLabelText(/I confirm I am at least 18 years old/i));

    const submitBtn = screen.getByRole('button', { name: /^Create Account$/i });
    fireEvent.submit(submitBtn.closest('form')!);

    await waitFor(() => expect(screen.getByText(/Check your email/i)).toBeTruthy());
    expect(screen.getByText('adaeze@workshop.ng')).toBeTruthy();

    const resendBtn = screen.getByRole('button', { name: /Resend confirmation email/i });
    fireEvent.click(resendBtn);

    await waitFor(() => expect(mockClientResend).toHaveBeenCalledTimes(1));
    expect(mockClientResend).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'signup',
        email: 'adaeze@workshop.ng',
      })
    );
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/Confirmation link resent/i));
    expect(screen.getByRole('button', { name: /Resend available in 60s/i })).toBeTruthy();
  });

  it('Sparse state: ROUTES.authConfirm preserves clean paths and encodes nested query strings', () => {
    expect(ROUTES.authConfirm()).toBe('/auth/confirm');
    expect(ROUTES.authConfirm(ROUTES.onboarding)).toBe('/auth/confirm?next=/onboarding');
    expect(ROUTES.authConfirm(`${ROUTES.resetPassword}?welcome=1`)).toBe(
      '/auth/confirm?next=%2Freset-password%3Fwelcome%3D1'
    );
  });

  it('Edge-case state: /auth/confirm allows encoded ?welcome=1 and blocks open-redirect attempts', async () => {
    mockServerVerifyOtp.mockResolvedValue({ error: null });

    const validInviteReq = new NextRequest(
      'https://app.mystitchbooks.com/auth/confirm?token_hash=tok123&type=invite&next=%2Freset-password%3Fwelcome%3D1'
    );
    const validRes = await confirmGet(validInviteReq);
    expect(validRes.headers.get('location')).toBe('https://app.mystitchbooks.com/reset-password?welcome=1');

    const maliciousReq = new NextRequest(
      'https://app.mystitchbooks.com/auth/confirm?token_hash=tok123&type=signup&next=//evil.example/phish'
    );
    const blockedRes = await confirmGet(maliciousReq);
    expect(blockedRes.headers.get('location')).toBe('https://app.mystitchbooks.com/dashboard');
  });

  it('Edge-case state: Signup resend error surfaces friendly alert and keeps button retryable', async () => {
    mockSignup.mockResolvedValue({ needsEmailConfirmation: true });
    mockClientResend.mockResolvedValue({ error: { message: 'Email rate limit exceeded' } });

    render(<SignupPage />);

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Tunde' } });
    fireEvent.change(screen.getByLabelText(/^Email$/i), { target: { value: 'tunde@shop.ng' } });
    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: 'StrongPass123!' } });
    fireEvent.change(screen.getByLabelText(/^Confirm Password$/i), { target: { value: 'StrongPass123!' } });
    fireEvent.click(screen.getByLabelText(/I confirm I am at least 18 years old/i));

    fireEvent.submit(screen.getByRole('button', { name: /^Create Account$/i }).closest('form')!);
    await waitFor(() => expect(screen.getByText(/Check your email/i)).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: /Resend confirmation email/i }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByRole('button', { name: /Resend confirmation email/i })).toBeTruthy();
  });
});

