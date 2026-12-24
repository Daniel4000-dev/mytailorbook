// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const mockPush = vi.fn();
const mockReplace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}));

vi.mock('next/image', () => ({
  default: (props: React.ImgHTMLAttributes<HTMLImageElement>) => <img {...props} alt={props.alt || ''} />,
}));

vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...rest }: React.HTMLAttributes<HTMLDivElement>) => <div {...rest}>{children}</div>,
  },
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const mockRefreshProfile = vi.fn().mockResolvedValue(undefined);
const mockLogout = vi.fn().mockResolvedValue(undefined);
let mockAuthState: {
  googleUserInfo: { isGoogleAccount: boolean; name?: string } | null;
  needsOnboarding: boolean;
  loading: boolean;
  refreshProfile: typeof mockRefreshProfile;
  logout: typeof mockLogout;
} = {
  googleUserInfo: null,
  needsOnboarding: true,
  loading: false,
  refreshProfile: mockRefreshProfile,
  logout: mockLogout,
};

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

const mockCompleteOnboarding = vi.fn();
vi.mock('@/app/auth-actions', () => ({
  completeOnboarding: (...args: unknown[]) => mockCompleteOnboarding(...args),
}));

import OnboardingPage from '@/app/onboarding/page';

describe('OnboardingPage Workshop Focus Selection & Decluttered Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState = {
      googleUserInfo: null,
      needsOnboarding: true,
      loading: false,
      refreshProfile: mockRefreshProfile,
      logout: mockLogout,
    };
    mockCompleteOnboarding.mockResolvedValue({ success: true });
  });

  afterEach(() => {
    cleanup();
  });

  it('State 1 (Rich Data): advances to Workshop Focus, marks selected goal with checked circle indicator, and switches cleanly', async () => {
    render(<OnboardingPage />);

    const shopInput = screen.getByLabelText(/Shop \/ Brand Name/i);
    fireEvent.change(shopInput, { target: { value: 'Kano Royal Bespoke' } });

    const nextBtn = screen.getByRole('button', { name: /Next: Workshop Focus/i });
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(screen.getByRole('radiogroup', { name: /Workshop focus/i })).toBeDefined();
    });

    const firstOption = screen.getByRole('radio', { name: /Always knowing what is happening with their order/i });
    const secondOption = screen.getByRole('radio', { name: /Keeping my word on delivery dates/i });

    expect(firstOption.getAttribute('aria-checked')).toBe('true');
    expect(firstOption.querySelector('svg')).not.toBeNull();
    expect(secondOption.getAttribute('aria-checked')).toBe('false');
    expect(secondOption.querySelector('svg')).toBeNull();

    // Selecting the second option checks its circle and unchecks the first
    fireEvent.click(secondOption);

    await waitFor(() => {
      expect(secondOption.getAttribute('aria-checked')).toBe('true');
      expect(secondOption.querySelector('svg')).not.toBeNull();
      expect(firstOption.getAttribute('aria-checked')).toBe('false');
      expect(firstOption.querySelector('svg')).toBeNull();
    });
  });

  it('State 2 (Sparse / Loading Data): renders calm loading state when user does not need onboarding yet', () => {
    mockAuthState = {
      ...mockAuthState,
      loading: true,
    };

    render(<OnboardingPage />);
    expect(screen.getByText(/Preparing your workshop/i)).toBeDefined();
  });

  it('State 3 (Edge-Case / Google OAuth Missing Terms): blocks submit with clear alert until 18+/Terms is ticked', async () => {
    mockAuthState = {
      ...mockAuthState,
      googleUserInfo: { isGoogleAccount: true, name: 'Terna Civir' },
    };

    render(<OnboardingPage />);

    const shopInput = screen.getByLabelText(/Shop \/ Brand Name/i);
    fireEvent.change(shopInput, { target: { value: 'Terna Tailoring' } });
    fireEvent.click(screen.getByRole('button', { name: /Next: Workshop Focus/i }));

    await waitFor(() => {
      expect(screen.getByRole('radiogroup', { name: /Workshop focus/i })).toBeDefined();
    });

    const submitBtn = screen.getByRole('button', { name: /Open My Shop/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeDefined();
      expect(mockCompleteOnboarding).not.toHaveBeenCalled();
    });
  });
});
