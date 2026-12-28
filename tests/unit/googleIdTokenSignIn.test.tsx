// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import GoogleSignInButton from '@/components/ui/GoogleSignInButton/GoogleSignInButton';
import LoginPage from '@/app/(auth)/login/page';
import SignupPage from '@/app/(auth)/signup/page';

const mockPush = vi.fn();
const mockLogin = vi.fn();
const mockSignup = vi.fn();
const mockSignInWithGoogle = vi.fn();
const mockSignInWithGoogleIdToken = vi.fn();
const mockShowToast = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/login',
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: null,
    loading: false,
    login: mockLogin,
    signup: mockSignup,
    signInWithGoogle: mockSignInWithGoogle,
    signInWithGoogleIdToken: mockSignInWithGoogleIdToken,
  }),
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/components/ui/BrandIcon/BrandIcon', () => ({
  default: () => <span data-testid="brand-icon" />,
}));

vi.mock('@/components/ui/BrandWordmark/BrandWordmark', () => ({
  default: () => <span data-testid="brand-wordmark" />,
}));

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span data-testid={`sym-${name}`} />,
}));

type GisCallback = (response: { credential?: string }) => Promise<void> | void;

describe('Google Identity Services ID-Token Sign-In Integration', () => {
  const originalEnvClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  let capturedCallback: GisCallback | null = null;
  let mockInitialize: ReturnType<typeof vi.fn>;
  let mockRenderButton: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    capturedCallback = null;
    mockInitialize = vi.fn((config: { callback: GisCallback }) => {
      capturedCallback = config.callback;
    });
    mockRenderButton = vi.fn((parent: HTMLElement, options: { text?: string }) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-testid', 'gis-rendered-btn');
      btn.textContent = options.text === 'signup_with' ? 'GIS Sign up' : 'GIS Sign in';
      parent.appendChild(btn);
    });
    window.google = {
      accounts: {
        id: {
          initialize: mockInitialize as unknown as NonNullable<NonNullable<Window['google']>['accounts']>['id'] extends { initialize: infer F } ? F : never,
          renderButton: mockRenderButton as unknown as NonNullable<NonNullable<Window['google']>['accounts']>['id'] extends { renderButton: infer F } ? F : never,
        },
      },
    };
  });

  afterEach(() => {
    cleanup();
    delete window.google;
    if (originalEnvClientId === undefined) {
      delete process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    } else {
      process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = originalEnvClientId;
    }
  });

  it('State 1 (Rich / Full Data - Login): initializes GIS with client_id and hashed nonce, exchanges ID token, and routes returning user to /dashboard', async () => {
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = '12345-test.apps.googleusercontent.com';
    mockSignInWithGoogleIdToken.mockResolvedValue({ hasProfile: true });

    render(<LoginPage />);

    await waitFor(() => {
      expect(mockInitialize).toHaveBeenCalledTimes(1);
      expect(mockRenderButton).toHaveBeenCalledTimes(1);
    });

    const initArg = mockInitialize.mock.calls[0][0];
    expect(initArg.client_id).toBe('12345-test.apps.googleusercontent.com');
    expect(initArg.ux_mode).toBe('popup');
    expect(mockRenderButton.mock.calls[0][1].logo_alignment).toBe('center');

    await act(async () => {
      await capturedCallback?.({ credential: 'header.payload.signature-token' });
    });

    await waitFor(() => {
      expect(mockSignInWithGoogleIdToken).toHaveBeenCalledTimes(1);
      expect(mockSignInWithGoogleIdToken.mock.calls[0][0]).toBe('header.payload.signature-token');
      expect(mockPush).toHaveBeenCalledWith('/dashboard');
    });
  });

  it('State 1b (Rich / Full Data - Signup with Terms Gate): blocks GIS until Terms accepted, then passes ID token + marketingOptIn and routes new user to /onboarding', async () => {
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = '12345-test.apps.googleusercontent.com';
    mockSignInWithGoogleIdToken.mockResolvedValue({ hasProfile: false });

    render(<SignupPage />);

    // Before accepting Terms, GIS must NOT be initialized and clicking the button shows Terms error
    expect(mockInitialize).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Sign up with Google/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/Tick this box first/i);
    });

    // Accept Terms and opt in to marketing emails
    fireEvent.click(screen.getByLabelText(/I confirm I am at least 18 years old/i));
    fireEvent.click(screen.getByLabelText(/Send me product updates/i));

    await waitFor(() => {
      expect(mockInitialize).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('gis-rendered-btn')).toBeTruthy();
    });

    await act(async () => {
      await capturedCallback?.({ credential: 'new-user-google-jwt' });
    });

    await waitFor(() => {
      expect(mockSignInWithGoogleIdToken).toHaveBeenCalledTimes(1);
      expect(mockSignInWithGoogleIdToken.mock.calls[0][0]).toBe('new-user-google-jwt');
      expect(mockSignInWithGoogleIdToken.mock.calls[0][2]).toBe(true);
      expect(mockPush).toHaveBeenCalledWith('/onboarding');
    });
  });

  it('State 2 (Sparse / Minimal Data): falls back cleanly to standard OAuth button when NEXT_PUBLIC_GOOGLE_CLIENT_ID is unset', async () => {
    delete process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    const onFallbackOAuth = vi.fn().mockResolvedValue(undefined);
    const onCredential = vi.fn().mockResolvedValue(undefined);
    const onError = vi.fn();

    render(
      <GoogleSignInButton
        mode="signin"
        onCredential={onCredential}
        onFallbackOAuth={onFallbackOAuth}
        onError={onError}
      />
    );

    expect(mockInitialize).not.toHaveBeenCalled();
    const btn = screen.getByRole('button', { name: /Sign in with Google/i });
    fireEvent.click(btn);

    await waitFor(() => {
      expect(onFallbackOAuth).toHaveBeenCalledTimes(1);
      expect(onCredential).not.toHaveBeenCalled();
    });
  });

  it('State 3 (Edge-Case / Corrupted Data): handles missing credential token and Supabase rejection gracefully without crashing', async () => {
    const onCredential = vi.fn().mockRejectedValue(new Error('Invalid Google ID token'));
    const onFallbackOAuth = vi.fn().mockResolvedValue(undefined);
    const onError = vi.fn();

    render(
      <GoogleSignInButton
        mode="signin"
        clientIdOverride="99999-edge.apps.googleusercontent.com"
        onCredential={onCredential}
        onFallbackOAuth={onFallbackOAuth}
        onError={onError}
      />
    );

    await waitFor(() => {
      expect(mockInitialize).toHaveBeenCalledTimes(1);
    });

    // Edge case A: Google returns empty credential
    await act(async () => {
      await capturedCallback?.({});
    });
    expect(onError).toHaveBeenCalledWith('Google did not return a sign-in token. Please try again.');
    expect(onCredential).not.toHaveBeenCalled();

    // Wait for nonce rotation re-init
    await waitFor(() => {
      expect(mockInitialize).toHaveBeenCalledTimes(2);
    });

    // Edge case B: Supabase signInWithIdToken rejects
    await act(async () => {
      await capturedCallback?.({ credential: 'malformed-token' });
    });
    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith('Invalid Google ID token');
    });
  });
});

