/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const mockPush = vi.fn();
const mockBack = vi.fn();
const mockShowToast = vi.fn();
const mockUpdateShop = vi.fn();
const mockUpsertCustomStyle = vi.fn();
const mockRenameCustomStyle = vi.fn();
const mockGetAuditLog = vi.fn();
const mockGetSizeCharts = vi.fn();

let mockIsDesktop = true;
let mockSubscriptionPlan: 'free' | 'pro' | 'business' = 'business';
let mockCustomStyles: Array<{
  name: string;
  basePrice?: number;
  gender?: 'male' | 'female';
  measurementFields?: { id: string; label: string }[];
}> = [
    {
      name: 'Senator Suit',
      basePrice: 45000,
      gender: 'male',
      measurementFields: [{ id: 'chest', label: 'Chest' }],
    },
  ];

let stableShop: Record<string, unknown> = {};
let stableShops: Record<string, unknown>[] = [];

function syncMockShop() {
  stableShop = {
    id: 'shop-1',
    name: 'Baan Fashion House',
    slug: 'baan-house',
    isPrimary: true,
    country: 'Nigeria',
    currency: 'NGN',
    phone: '+2348012345678',
    subscriptionStatus: mockSubscriptionPlan === 'free' ? 'free' : 'active',
    subscriptionPlan: mockSubscriptionPlan,
    customStyles: mockCustomStyles,
    defaultTrackingLinkEnabled: true,
  };
  stableShops = [stableShop];
}
syncMockShop();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack, replace: vi.fn() }),
}));

vi.mock('next/image', () => ({
  default: (props: React.ImgHTMLAttributes<HTMLImageElement>) => <img {...props} alt={props.alt || ''} />,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: {
      uid: 'owner-1',
      name: 'Master Tailor',
      email: 'owner@gmail.com',
      role: 'OrgAdmin',
      marketingOptIn: true,
    },
    isOwner: true,
    loading: false,
    updateAvatar: vi.fn(),
    refreshProfile: vi.fn(),
    logout: vi.fn(),
  }),
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    currentShop: stableShop,
    shops: stableShops,
    isLoaded: true,
    updateShop: (...args: unknown[]) => mockUpdateShop(...args),
    upsertCustomStyle: (...args: unknown[]) => mockUpsertCustomStyle(...args),
    renameCustomStyle: (...args: unknown[]) => mockRenameCustomStyle(...args),
  }),
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/lib/hooks/useIsDesktop', () => ({
  useIsDesktop: () => mockIsDesktop,
}));

vi.mock('@/app/actions', () => ({
  getAuditLogAction: (...args: unknown[]) => mockGetAuditLog(...args),
}));

vi.mock('@/app/actions/sizeCharts', () => ({
  getSizeChartsAction: (...args: unknown[]) => mockGetSizeCharts(...args),
  createSizeChartAction: vi.fn().mockResolvedValue({}),
  updateSizeChartAction: vi.fn().mockResolvedValue({}),
  deleteSizeChartAction: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/app/auth-actions', () => ({
  leaveWorkshopForOwnShopAction: vi.fn().mockResolvedValue({}),
  updateMarketingConsentAction: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock('@/components/layout/PageLayout/PageLayout', () => ({
  default: ({
    width,
    header,
    children,
  }: {
    width?: string;
    header?: React.ReactNode;
    children: React.ReactNode;
  }) => (
    <div data-testid="page-layout" data-width={width}>
      {header}
      {children}
    </div>
  ),
}));

vi.mock('@/components/layout/TopBar/TopBar', () => ({
  default: ({ title }: { title: string }) => <header data-testid="mobile-topbar">{title}</header>,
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

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span>{name}</span>,
}));

vi.mock('@/components/settings/AccountDangerZone', () => ({
  ExportDataButton: () => <button type="button">Export Data</button>,
  AccountDangerZone: () => <div>Danger Zone</div>,
}));

vi.mock('@/app/(app)/settings/_components/PushNotificationToggle', () => ({
  default: () => <div>Push Toggle</div>,
}));

vi.mock('@/app/(app)/settings/_components/NotificationPreferencesCard', () => ({
  default: () => <div>Notification Preferences</div>,
}));

vi.mock('@/components/orders/CustomStyleFieldBuilder/CustomStyleFieldBuilder', () => ({
  default: () => null,
}));

vi.mock('@/components/ui/GarmentSilhouette/GarmentSilhouette', () => ({
  default: () => <div>Silhouette</div>,
}));

import StudioSettingsPage from '@/app/(app)/settings/studio/page';
import MessageTemplatesSettingsPage from '@/app/(app)/settings/messages/page';
import AccountSettingsPage from '@/app/(app)/settings/account/page';
import ActivityLogPage from '@/app/(app)/settings/activity/page';
import SizeChartsPage from '@/app/(app)/settings/size-charts/page';
import CustomStylesSettingsPage from '@/app/(app)/settings/styles/page';

describe('Desktop Settings Sub-Pages Elevation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsDesktop = true;
    mockSubscriptionPlan = 'business';
    mockCustomStyles = [
      {
        name: 'Senator Suit',
        basePrice: 45000,
        gender: 'male',
        measurementFields: [{ id: 'chest', label: 'Chest' }],
      },
    ];
    syncMockShop();
    mockGetAuditLog.mockResolvedValue([
      {
        id: 'log-1',
        actorName: 'Master Tailor',
        action: 'payment.recorded',
        diff: { amount: 25000 },
        createdAt: '2026-05-01T12:00:00Z',
      },
    ]);
    mockGetSizeCharts.mockResolvedValue([
      {
        id: 'chart-1',
        name: 'Men Casual Shirts',
        measurements: { S: 'Chest 40, L 30', M: 'Chest 42, L 31' },
      },
    ]);
  });

  afterEach(() => {
    cleanup();
  });

  it('Rich State (Desktop): Studio, Messages, and Account render wide two-column desktop layouts with executive headers', () => {
    const { unmount } = render(<StudioSettingsPage />);
    expect(screen.getByTestId('page-layout').getAttribute('data-width')).toBe('full');
    expect(screen.getByRole('heading', { name: 'Studio Profile' })).toBeTruthy();
    expect(screen.getAllByText('@baan-house').length).toBeGreaterThanOrEqual(2);
    unmount();

    const m = render(<MessageTemplatesSettingsPage />);
    expect(screen.getByTestId('page-layout').getAttribute('data-width')).toBe('full');
    expect(screen.getByRole('heading', { name: 'Order Update Messages' })).toBeTruthy();
    expect(screen.getByText('Sample WhatsApp Preview')).toBeTruthy();
    m.unmount();

    render(<AccountSettingsPage />);
    expect(screen.getByTestId('page-layout').getAttribute('data-width')).toBe('full');
    expect(screen.getByRole('heading', { name: /Account & Security/i })).toBeTruthy();
    expect(screen.getByText('Master Tailor')).toBeTruthy();
  });

  it('Rich & Interactive State (Desktop): Activity Log, Size Charts, and Garment Styles render wide headers and open creation flows', async () => {
    const a = render(<ActivityLogPage />);
    await waitFor(() => {
      expect(screen.getByText('1 events')).toBeTruthy();
    });
    expect(screen.getByText(/Event & Team Member/i)).toBeTruthy();
    a.unmount();

    const s = render(<SizeChartsPage />);
    await waitFor(() => {
      expect(screen.getByText('Men Casual Shirts')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /New Size Chart/i }));
    expect(screen.getByTestId('bottom-sheet')).toBeTruthy();
    s.unmount();

    render(<CustomStylesSettingsPage />);
    expect(screen.getByText('1 styles')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /\+ New Style/i }));
    expect(screen.getByRole('heading', { name: 'Add Signature Style' })).toBeTruthy();
  });

  it('Sparse & Edge-Case State (Mobile + Pro Gate): falls back to narrow mobile TopBar and gates Activity Log on Pro', async () => {
    mockIsDesktop = false;
    mockSubscriptionPlan = 'pro';
    mockCustomStyles = [];
    syncMockShop();
    mockGetSizeCharts.mockResolvedValueOnce([]);

    const a = render(<ActivityLogPage />);
    expect(screen.getByTestId('page-layout').getAttribute('data-width')).toBe('narrow');
    expect(screen.getByTestId('mobile-topbar')).toBeTruthy();
    expect(screen.getByTestId('activity-business-gate')).toBeTruthy();
    a.unmount();

    const s = render(<SizeChartsPage />);
    await waitFor(() => {
      expect(screen.getByText('No size charts yet')).toBeTruthy();
    });
    s.unmount();

    render(<CustomStylesSettingsPage />);
    expect(screen.getByTestId('page-layout').getAttribute('data-width')).toBe('narrow');
  });
});
