// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import {
  hasActiveProAccess,
  hasBusinessAccess,
  getEffectivePlanLevel,
  getStaffSeatLimit,
  getSmartCaptureTierLimits,
  getSubscriptionNoticeState,
  FREE_MONTHLY_ORDER_LIMIT,
  FREE_SMART_CAPTURE_MONTHLY_LIMIT,
  FREE_SMART_CAPTURE_DAILY_LIMIT,
} from '@/lib/subscription';
import VoiceTapeHUD from '@/components/orders/VoiceTapeHUD/VoiceTapeHUD';
import InventoryPage from '@/app/(app)/inventory/page';
import ReportsPage from '@/app/(app)/reports/page';
import MessageTemplatesSettingsPage from '@/app/(app)/settings/messages/page';

const mockPush = vi.fn();
const mockBack = vi.fn();
const mockUpdateShop = vi.fn();
const mockUpdateInventoryItem = vi.fn();
const mockShowToast = vi.fn();
const mockGetFinancialReport = vi.fn();

let mockDataState: Record<string, unknown> = {};

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack, replace: vi.fn() }),
  usePathname: () => '/reports',
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => mockDataState,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'owner-1', name: 'Bola Tailor', role: 'Owner' },
    isOwner: true,
  }),
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/app/actions', () => ({
  getFinancialReport: (...args: unknown[]) => mockGetFinancialReport(...args),
}));

vi.mock('@/lib/hooks/useIsDesktop', () => ({
  useIsDesktop: () => false,
}));

vi.mock('@/components/layout/PageLayout/PageLayout', () => ({
  default: ({ header, children }: { header?: React.ReactNode; children: React.ReactNode }) => (
    <div>
      {header}
      {children}
    </div>
  ),
}));

vi.mock('@/components/layout/TopBar/TopBar', () => ({
  default: ({ title }: { title?: string }) => <header>{title}</header>,
}));

vi.mock('@/components/layout/NotificationBell/NotificationBell', () => ({
  default: () => <span data-testid="notif-bell" />,
}));

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span data-testid={`sym-${name}`} />,
}));

vi.mock('@/app/(app)/reports/_components/DonutChart', () => ({
  default: () => <div data-testid="donut-chart" />,
}));

vi.mock('@/app/(app)/reports/_components/TrendChart', () => ({
  default: () => <div data-testid="trend-chart" />,
}));

vi.mock('@/app/(app)/reports/_components/DebtMeter', () => ({
  default: () => <div data-testid="debt-meter" />,
}));

const FREE_SHOP = {
  id: 'shop-free',
  name: 'Bola Stitches',
  currency: 'NGN',
  businessMode: 'bespoke',
  subscriptionStatus: 'free',
  subscriptionPlan: null,
  trialEndsAt: null,
  currentPeriodEnd: null,
  graceExpiresAt: null,
};

const PRO_SHOP = {
  ...FREE_SHOP,
  id: 'shop-pro',
  subscriptionStatus: 'active',
  subscriptionPlan: 'pro',
  currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
};

describe('Free Tier Anti-Nag & Strict Boundary Enforcement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetFinancialReport.mockResolvedValue({
      data: {
        branches: [],
        totals: {
          collected: 120000,
          outstanding: 30000,
          revenueWithCostData: 120000,
          costTotal: 40000,
          marginTotal: 80000,
          ordersWithCostCount: 3,
          totalExpenses: 15000,
          netProfit: 105000,
          expenseBreakdown: [],
          trendData: [],
          bespokeRevenue: 150000,
          bespokeCollected: 120000,
          bespokeOutstanding: 30000,
          bespokeOrdersCount: 4,
          showroomRevenue: 0,
          showroomCollected: 0,
          showroomUnitsSold: 0,
          showroomOrdersCount: 0,
        },
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('State 1 (Strict Tier Math & Expired Edge Cases): never grants beyond-free access to Free or expired accounts', () => {
    const pastIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const freeLikeShops = [
      FREE_SHOP,
      { ...FREE_SHOP, subscriptionStatus: 'trialing', trialEndsAt: pastIso },
      { ...FREE_SHOP, subscriptionStatus: 'active', currentPeriodEnd: pastIso, paystackSubscriptionCode: null },
      { ...FREE_SHOP, subscriptionStatus: 'past_due', graceExpiresAt: pastIso },
      { ...FREE_SHOP, subscriptionStatus: 'paused', currentPeriodEnd: pastIso },
      { ...FREE_SHOP, subscriptionStatus: 'canceled' },
      null,
    ];

    for (const shop of freeLikeShops) {
      expect(hasActiveProAccess(shop)).toBe(false);
      expect(hasBusinessAccess(shop)).toBe(false);
      expect(getEffectivePlanLevel(shop)).toBe('free');
      expect(getStaffSeatLimit(shop)).toBe(0);
    }

    // Free limits match exact agreed Nigerian bespoke tiers
    expect(FREE_MONTHLY_ORDER_LIMIT).toBe(15);
    expect(FREE_SMART_CAPTURE_MONTHLY_LIMIT).toBe(8);
    expect(FREE_SMART_CAPTURE_DAILY_LIMIT).toBe(4);
    expect(getSmartCaptureTierLimits('free')).toEqual({
      tier: 'free',
      dailyLimit: 4,
      monthlyLimit: 8,
    });

    // Brand-new Free workshop sees zero unsolicited subscription popups/banners
    expect(getSubscriptionNoticeState(FREE_SHOP)).toEqual({ kind: 'none' });
  });

  it('State 2 (Anti-Nag on Free Features): VoiceTapeHUD and ReportsPage never bother Free users with Upgrade prompts while within Free allowance', () => {
    // 1. VoiceTapeHUD with 6 of 8 captures remaining -> ZERO Upgrade to Pro prompt
    render(
      <VoiceTapeHUD
        isListening={false}
        isSupported={true}
        interimTranscript=""
        lastCaptured={null}
        error={null}
        onToggle={vi.fn()}
        voiceMode="ai"
        onModeChange={vi.fn()}
        aiQuota={{
          tier: 'free',
          canCapture: true,
          remaining: 6,
          dailyLimit: 4,
          monthlyLimit: 8,
          usedToday: 2,
          usedThisMonth: 2,
          blockedReason: null,
        }}
      />
    );
    expect(screen.queryByText(/Upgrade to Pro/i)).toBeNull();
    cleanup();

    // 2. ReportsPage on Free tier -> shows 30-day earnings cleanly with ZERO Upgrade banners,
    //    but blocks All Time & Previous Month when explicitly clicked
    mockDataState = {
      currentShop: FREE_SHOP,
      billingShop: FREE_SHOP,
      orders: [],
      isLoaded: true,
    };
    render(<ReportsPage />);
    expect(screen.queryByText(/Upgrade to Pro/i)).toBeNull();
    expect(screen.queryByText(/Move to Pro/i)).toBeNull();

    // Attempting to access Pro-only "All Time" history redirects to billing rather than exposing full history
    fireEvent.click(screen.getByRole('button', { name: 'All Time' }));
    expect(mockPush).toHaveBeenCalledWith('/settings/billing?from=reports_history');
  });

  it('State 3 (Zero Beyond-Free Advantages): Free users are blocked from Pro Materials Stockroom and Custom WhatsApp Templates', () => {
    // 1. Inventory (Materials Stockroom) -> blocked on Free
    mockDataState = {
      currentShop: FREE_SHOP,
      billingShop: FREE_SHOP,
      inventory: [
        { id: 'inv-1', shopId: 'shop-free', itemName: 'Navy Cashmere', quantity: 12, unit: 'yards', lowStockThreshold: 3 },
      ],
      isLoaded: true,
      updateInventoryItem: mockUpdateInventoryItem,
    };
    render(<InventoryPage />);
    expect(screen.getByText('Materials Stockroom is a Pro Feature')).toBeTruthy();
    expect(screen.queryByText('Navy Cashmere')).toBeNull();
    cleanup();

    // Verify Pro users DO see their inventory cleanly
    mockDataState = {
      ...mockDataState,
      currentShop: PRO_SHOP,
      billingShop: PRO_SHOP,
    };
    render(<InventoryPage />);
    expect(screen.getByText('Navy Cashmere')).toBeTruthy();
    cleanup();

    // 2. Custom WhatsApp Templates (/settings/messages) -> Free users cannot open custom editor
    mockDataState = {
      currentShop: FREE_SHOP,
      billingShop: FREE_SHOP,
      updateShop: mockUpdateShop,
    };
    render(<MessageTemplatesSettingsPage />);
    fireEvent.click(screen.getByRole('button', { name: /Reach-Out Note Template/i }));
    expect(mockPush).toHaveBeenCalledWith('/settings/billing?from=whatsapp_templates');
    expect(mockUpdateShop).not.toHaveBeenCalled();
  });
});

