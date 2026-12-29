// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import UpgradeModal from '@/components/settings/UpgradeModal/UpgradeModal';
import type { Shop } from '@/lib/types';

let mockIsNative = false;
let mockShop: Partial<Shop> | null = null;
const mockShowToast = vi.fn();
const mockInitSub = vi.fn();
const mockStartTrial = vi.fn();

vi.mock('@/lib/nativeShell', () => ({
  isCapacitorNative: () => mockIsNative,
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    currentShop: mockShop,
  }),
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({
    showToast: mockShowToast,
  }),
}));

vi.mock('@/app/actions/payments', () => ({
  initializeSubscription: (...args: unknown[]) => mockInitSub(...args),
  startFreeTrial: (...args: unknown[]) => mockStartTrial(...args),
}));

vi.mock('@/components/ui/Modal/Modal', () => ({
  default: ({ isOpen, children }: { isOpen: boolean; children: React.ReactNode }) =>
    isOpen ? <div data-testid="modal-root">{children}</div> : null,
}));

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span data-testid={`sym-${name}`} />,
}));

describe('UpgradeModal Play Store Native Compliance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsNative = false;
    mockShop = null;
  });

  afterEach(() => {
    cleanup();
  });

  it('Rich State (Native Android Shell): hides Paystack checkout and shows web-management notice', () => {
    mockIsNative = true;
    mockShop = {
      id: 'shop-rich-1',
      name: 'Crown Tailors',
      businessMode: 'bespoke',
      subscriptionStatus: 'free',
      trialUsedAt: undefined,
    };
    const onClose = vi.fn();

    render(
      <UpgradeModal
        isOpen
        onClose={onClose}
        title="Unlock Unlimited Orders"
        reason="Monthly limit reached."
        dismissLabel="Cancel"
      />
    );

    const notice = screen.getByTestId('native-upgrade-notice');
    expect(notice.textContent).toMatch(/managed outside this app/i);
    expect(notice.textContent).not.toMatch(/mystitchbooks\.com/i);
    expect(screen.queryByRole('button', { name: /Start 30-Day Free Trial/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Upgrade to Premium/i })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockInitSub).not.toHaveBeenCalled();
    expect(mockStartTrial).not.toHaveBeenCalled();
  });

  it('Sparse State (Web Browser): renders interval selector and Paystack checkout CTA', () => {
    mockIsNative = false;
    mockShop = {
      id: 'shop-sparse-1',
      subscriptionStatus: 'free',
      trialUsedAt: '2026-01-01T00:00:00Z',
    };

    render(<UpgradeModal isOpen onClose={vi.fn()} />);

    expect(screen.queryByTestId('native-upgrade-notice')).toBeNull();
    expect(screen.getByRole('button', { name: /Upgrade to Premium/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Yearly/i })).toBeTruthy();
  });

  it('Edge-Case State (Null/Corrupted Shop in Native Shell): renders safely without crashing', () => {
    mockIsNative = true;
    mockShop = null;
    const onClose = vi.fn();

    render(<UpgradeModal isOpen onClose={onClose} />);
    expect(screen.getByTestId('native-upgrade-notice')).toBeTruthy();
    expect(mockInitSub).not.toHaveBeenCalled();
  });
});

