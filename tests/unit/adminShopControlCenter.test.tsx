// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import ShopStaffDashboard from '@/app/(admin)/admin/organizations/[id]/ShopStaffDashboard';
import ShopControlsCard from '@/app/(admin)/admin/organizations/[id]/ShopControlsCard';
import type { OrganizationTeamMember, ShopStaffActivityItem } from '@/lib/admin/queries';

const mockUpdateRole = vi.fn();
const mockToggleStaffActive = vi.fn();
const mockResetPassword = vi.fn();
const mockForceSignOut = vi.fn();
const mockUpdateMode = vi.fn();
const mockGrantComp = vi.fn();
const mockRevokeSub = vi.fn();
const mockUpdateStreak = vi.fn();
const mockOverrideStatus = vi.fn();
const mockUpdateProfile = vi.fn();
const mockResetAiQuota = vi.fn();
const mockSendNudge = vi.fn();
const mockToggleWorkshopSuspension = vi.fn();
const mockToggleShopWhitelist = vi.fn();

vi.mock('@/app/(admin)/admin/organizations/[id]/actions', () => ({
  updateStaffMemberRoleAction: (...args: unknown[]) => mockUpdateRole(...args),
  toggleStaffMemberActiveAction: (...args: unknown[]) => mockToggleStaffActive(...args),
  resetMemberPasswordAction: (...args: unknown[]) => mockResetPassword(...args),
  forceSignOutMemberAction: (...args: unknown[]) => mockForceSignOut(...args),
  updateShopBusinessModeAction: (...args: unknown[]) => mockUpdateMode(...args),
  grantCompedSubscriptionAction: (...args: unknown[]) => mockGrantComp(...args),
  revokeSubscriptionAction: (...args: unknown[]) => mockRevokeSub(...args),
  updateShopStreakAction: (...args: unknown[]) => mockUpdateStreak(...args),
  overrideShopSubscriptionStatusAction: (...args: unknown[]) => mockOverrideStatus(...args),
  updateShopProfileAction: (...args: unknown[]) => mockUpdateProfile(...args),
  resetShopAiQuotaTodayAction: (...args: unknown[]) => mockResetAiQuota(...args),
  sendShopDirectNudgeAction: (...args: unknown[]) => mockSendNudge(...args),
  toggleWorkshopSuspensionAction: (...args: unknown[]) => mockToggleWorkshopSuspension(...args),
  toggleShopWhitelistAction: (...args: unknown[]) => mockToggleShopWhitelist(...args),
}));

const mockShowToast = vi.fn();
vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span data-testid={`sym-${name}`} />,
}));

const RICH_TEAM: OrganizationTeamMember[] = [
  {
    id: 'user-owner',
    name: 'Amina Bello',
    email: 'amina@houseofamina.ng',
    role: 'Owner',
    shopId: 'shop-1',
    avatarUrl: null,
    lastActiveAt: new Date().toISOString(),
    isOnlineNow: true,
    createdAt: '2026-01-10T10:00:00Z',
    active: true,
    assignedOrdersCount: 12,
    completedOrdersCount: 9,
    actions7d: 18,
    actions30d: 45,
    aiCaptures30d: 14,
  },
  {
    id: 'user-cutter',
    name: 'Tunde Ade',
    email: 'tunde@houseofamina.ng',
    role: 'Cutter',
    shopId: 'shop-1',
    avatarUrl: null,
    lastActiveAt: new Date().toISOString(),
    isOnlineNow: true,
    createdAt: '2026-02-05T10:00:00Z',
    active: true,
    assignedOrdersCount: 8,
    completedOrdersCount: 6,
    actions7d: 11,
    actions30d: 29,
    aiCaptures30d: 3,
  },
];

const RICH_ACTIVITY: ShopStaffActivityItem[] = [
  {
    id: 'act-1',
    shopId: 'shop-1',
    shopName: 'House of Amina',
    actorId: 'user-cutter',
    actorName: 'Tunde Ade',
    actorRole: 'Cutter',
    category: 'order',
    actionRaw: 'order.stage_move',
    actionLabel: 'Moved garment to Sewing',
    details: 'Client: Chidi Okafor',
    createdAt: '2026-12-15T09:00:00Z',
  },
  {
    id: 'act-2',
    shopId: 'shop-1',
    shopName: 'House of Amina',
    actorId: 'user-owner',
    actorName: 'Amina Bello',
    actorRole: 'Owner',
    category: 'ai',
    actionRaw: 'ai.notebook_scan',
    actionLabel: 'Scanned Measurement Notebook',
    details: '4 clients detected',
    createdAt: '2026-12-15T08:30:00Z',
  },
];

const RICH_SHOP = {
  id: 'shop-1',
  name: 'House of Amina',
  slug: 'house-of-amina',
  isPrimary: true,
  businessMode: 'bespoke' as const,
  subscriptionStatus: 'active',
  subscriptionPlan: 'pro',
  currentPeriodEnd: '2027-01-15T00:00:00Z',
  graceExpiresAt: null,
  streakCurrent: 14,
  streakBest: 22,
  streakFreezes: 2,
  xp: 1200,
  phone: '+2348031234567',
  address: '14 Admiralty Way, Lekki',
  currency: 'NGN',
  dailyCapacity: 10,
  vacationMode: false,
  aiCapturesToday: 6,
  aiCapturesMonth: 28,
  createdAt: '2026-01-10T10:00:00Z',
};

describe('Admin Shop Staff & Total Control Center Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.confirm = vi.fn(() => true);
  });

  afterEach(() => {
    cleanup();
  });

  it('State 1 (Rich / Full Data): filters per-staff activity and invokes staff & shop admin controls', async () => {
    mockUpdateRole.mockResolvedValue({ success: true, message: 'Role updated to Machinist.' });
    mockResetPassword.mockResolvedValue({
      success: true,
      message: 'Recovery link ready.',
      recoveryLink: 'https://mystitchbook.com/reset?token=abc123',
    });
    mockUpdateProfile.mockResolvedValue({ success: true, message: 'Profile saved.' });
    mockResetAiQuota.mockResolvedValue({ success: true, message: 'Cleared 6 AI captures.' });

    render(
      <div>
        <ShopStaffDashboard
          orgId="org-1"
          orgName="House of Amina"
          branches={[{ id: 'shop-1', name: 'House of Amina' }]}
          team={RICH_TEAM}
          shopActivity={RICH_ACTIVITY}
        />
        <ShopControlsCard
          orgId="org-1"
          shop={RICH_SHOP}
          ownerEmail="amina@houseofamina.ng"
          isWorkshopSuspended={false}
        />
      </div>
    );

    // Both activities visible initially
    expect(screen.getByText('Moved garment to Sewing')).toBeTruthy();
    expect(screen.getByText('Scanned Measurement Notebook')).toBeTruthy();

    // Filter to Tunde Ade via member pill
    fireEvent.click(screen.getByRole('button', { name: /Tunde Ade/i }));
    expect(screen.getByText('Moved garment to Sewing')).toBeTruthy();
    expect(screen.queryByText('Scanned Measurement Notebook')).toBeNull();

    // Change Tunde's role inline
    const roleSelect = screen.getByLabelText('Role for Tunde Ade');
    fireEvent.change(roleSelect, { target: { value: 'Machinist' } });
    await waitFor(() => {
      expect(mockUpdateRole).toHaveBeenCalledWith(
        expect.objectContaining({ memberId: 'user-cutter', newRole: 'Machinist' })
      );
      expect(screen.getByText('Role updated to Machinist.')).toBeTruthy();
    });

    // Generate password reset link once previous transition settles
    const resetBtns = screen.getAllByRole('button', { name: /Reset PW/i });
    await waitFor(() => {
      expect((resetBtns[0] as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(resetBtns[0]);
    await waitFor(() => {
      expect(mockResetPassword).toHaveBeenCalled();
      expect(screen.getByDisplayValue('https://mystitchbook.com/reset?token=abc123')).toBeTruthy();
    });

    // Switch to Workshop Profile tab and save
    fireEvent.click(screen.getByRole('button', { name: /Workshop Profile/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save Workshop Profile/i }));
    await waitFor(() => {
      expect(mockUpdateProfile).toHaveBeenCalledWith(
        expect.objectContaining({ shopId: 'shop-1', name: 'House of Amina' })
      );
    });

    // Switch to AI Captures tab on ShopControlsCard and reset today's quota
    const aiButtons = screen.getAllByRole('button', { name: /AI Captures/i });
    fireEvent.click(aiButtons[aiButtons.length - 1]);
    const resetAiBtn = screen.getByRole('button', { name: /Reset Today's AI Quota/i });
    await waitFor(() => {
      expect((resetAiBtn as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(resetAiBtn);
    await waitFor(() => {
      expect(mockResetAiQuota).toHaveBeenCalledWith(
        expect.objectContaining({ shopId: 'shop-1', orgId: 'org-1' })
      );
    });
  });

  it('State 2 (Sparse / Minimal Data): renders solo workshop with zero staff and zero activity safely', () => {
    render(
      <div>
        <ShopStaffDashboard
          orgId="org-sparse"
          orgName="Solo Craft"
          branches={[]}
          team={[]}
          shopActivity={[]}
        />
        <ShopControlsCard
          orgId="org-sparse"
          shop={{
            id: 'shop-sparse',
            name: 'Solo Craft',
            slug: null,
            isPrimary: true,
            businessMode: null,
            subscriptionStatus: null,
            subscriptionPlan: null,
            currentPeriodEnd: null,
            graceExpiresAt: null,
            streakCurrent: 0,
            streakBest: 0,
            streakFreezes: 0,
            xp: 0,
            createdAt: null,
          }}
        />
      </div>
    );

    expect(screen.getByText('No team accounts registered for this workshop yet.')).toBeTruthy();
    expect(screen.getByText(/No activity matches the current staff or category filter/i)).toBeTruthy();
    expect(screen.getByText('Solo Craft')).toBeTruthy();
  });

  it('State 3 (Edge-Case / Corrupted Data): handles invalid dates, missing names/emails, and failed server actions gracefully', async () => {
    mockToggleWorkshopSuspension.mockResolvedValue({
      success: false,
      error: 'Database temporarily unavailable',
    });

    render(
      <div>
        <ShopStaffDashboard
          orgId="org-edge"
          orgName="Edge Shop"
          branches={[{ id: 'shop-edge', name: 'Edge Shop' }]}
          team={[
            {
              id: 'm-corrupt',
              name: null,
              email: null,
              role: null,
              shopId: 'unknown-branch',
              avatarUrl: null,
              lastActiveAt: 'not-a-valid-date',
              isOnlineNow: false,
              createdAt: 'bad-date',
              active: false,
              assignedOrdersCount: 0,
              completedOrdersCount: 0,
              actions7d: 0,
              actions30d: 0,
              aiCaptures30d: 0,
            },
          ]}
          shopActivity={[
            {
              id: 'a-corrupt',
              shopId: 'shop-edge',
              shopName: 'Edge Shop',
              actorId: null,
              actorName: 'Unknown',
              actorRole: 'Staff',
              category: 'system',
              actionRaw: '',
              actionLabel: 'Unknown event',
              details: null,
              createdAt: 'invalid-timestamp',
            },
          ]}
        />
        <ShopControlsCard
          orgId="org-edge"
          shop={{ ...RICH_SHOP, id: 'shop-edge', name: 'Edge Shop' }}
          isWorkshopSuspended={false}
        />
      </div>
    );

    expect(screen.getByText('Unnamed Member')).toBeTruthy();
    expect(screen.getByText('Suspended')).toBeTruthy();

    // Trigger suspension failure and verify error banner & toast render safely
    fireEvent.click(screen.getByRole('button', { name: /Security & Nudge/i }));
    fireEvent.click(screen.getByRole('button', { name: /Suspend Entire Workshop/i }));
    await waitFor(() => {
      expect(screen.getByText('Database temporarily unavailable')).toBeTruthy();
      expect(mockShowToast).toHaveBeenCalledWith('Database temporarily unavailable', 'error');
    });
  });

  it('whitelists and unwhitelists workshops via Subscription tab with toast feedback', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    mockToggleShopWhitelist.mockResolvedValueOnce({
      success: true,
      message: 'Whitelisted House of Amina on PRO (complimentary lifetime access).',
    });

    const { unmount } = render(
      <ShopControlsCard orgId="org-1" shop={{ ...RICH_SHOP, subscriptionStatus: 'free' }} />
    );

    fireEvent.click(screen.getByRole('button', { name: /Subscription/i }));
    fireEvent.click(screen.getByRole('button', { name: /Whitelist VIP/i }));

    await waitFor(() => {
      expect(mockToggleShopWhitelist).toHaveBeenCalledWith({
        shopId: RICH_SHOP.id,
        orgId: 'org-1',
        whitelist: true,
        plan: 'pro',
      });
      expect(mockShowToast).toHaveBeenCalledWith(
        'Whitelisted House of Amina on PRO (complimentary lifetime access).',
        'success'
      );
    });
    unmount();

    mockToggleShopWhitelist.mockResolvedValueOnce({
      success: true,
      message: 'Removed whitelist for House of Amina — reverted to Free plan.',
    });

    render(
      <ShopControlsCard
        orgId="org-1"
        shop={{
          ...RICH_SHOP,
          subscriptionStatus: 'active',
          currentPeriodEnd: '2099-12-31T23:59:59.000Z',
        }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Subscription/i }));
    expect(screen.getByText(/Lifetime \(No Billing\)/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Unwhitelist/i }));

    await waitFor(() => {
      expect(mockToggleShopWhitelist).toHaveBeenCalledWith({
        shopId: RICH_SHOP.id,
        orgId: 'org-1',
        whitelist: false,
        plan: 'pro',
      });
    });
  });
});

