// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import UserHealthPanel from '@/app/(admin)/admin/active-users/UserHealthPanel';
import { MAX_SHOP_NAME_LENGTH, onboardingSchema } from '@/lib/validations';
import { normalizeUpgradeSource } from '@/lib/subscription';
import type { UserHealthTelemetry } from '@/lib/admin/engagementTypes';

const richHealth: UserHealthTelemetry = {
  newUsersSummary: {
    totalNew30d: 3,
    withCustomers: 2,
    withOrders: 1,
    activated: 1,
    stuckCount: 2,
    activationRatePct: 33,
  },
  newUsers: [
    {
      shopId: 'shop-new-1',
      shopName: 'Kano Royal Cuts',
      orgId: 'org-new-1',
      businessMode: 'bespoke',
      shopPhone: '+2348012345678',
      subscriptionStatus: 'free',
      createdAt: '2026-12-15T10:00:00Z',
      daysSinceSignup: 3,
      hasCustomers: false,
      hasOrders: false,
      hasProgressedOrder: false,
      hasPayments: false,
      customersCount: 0,
      ordersCount: 0,
      paymentsCount: 0,
      activationStage: 'stuck_no_customers',
      stuckSummary: 'Signed up 3d ago · No clients added yet',
      suggestedWhatsAppText: 'Hello Kano Royal Cuts! Need a hand adding your first client?',
    },
    {
      shopId: 'shop-new-2',
      shopName: 'Lekki Bespoke House',
      orgId: 'org-new-2',
      businessMode: 'hybrid',
      shopPhone: null,
      subscriptionStatus: 'trialing',
      createdAt: '2026-12-12T10:00:00Z',
      daysSinceSignup: 6,
      hasCustomers: true,
      hasOrders: true,
      hasProgressedOrder: true,
      hasPayments: true,
      customersCount: 4,
      ordersCount: 2,
      paymentsCount: 2,
      activationStage: 'activated',
      stuckSummary: 'Activated · Using clients, orders & workshop flow',
      suggestedWhatsAppText: 'Hello Lekki Bespoke House! Glad to see you active.',
    },
  ],
  establishedSummary: {
    totalEstablished: 2,
    growingCount: 1,
    steadyCount: 0,
    coolingDownCount: 1,
    dormantCount: 0,
  },
  establishedUsers: [
    {
      shopId: 'shop-est-1',
      shopName: 'Abuja Threads',
      orgId: 'org-est-1',
      businessMode: 'bespoke',
      shopPhone: '+2348098765432',
      subscriptionStatus: 'active',
      createdAt: '2026-09-01T10:00:00Z',
      tenureDays: 108,
      totalCustomers: 45,
      totalOrders: 62,
      deliveredOrders: 54,
      totalPayments: 70,
      actionsLast7d: 2,
      actionsPrev7d: 14,
      lastActiveAt: '2026-12-16T10:00:00Z',
      healthStatus: 'cooling_down',
      healthNote: 'Cooling down · Dropped from 14 to 2 actions this week',
      suggestedWhatsAppText: 'Hello Abuja Threads! Noticed your shop was quieter this week.',
    },
    {
      shopId: 'shop-est-2',
      shopName: 'Ikeja Master Tailors',
      orgId: 'org-est-2',
      businessMode: 'bespoke',
      shopPhone: null,
      subscriptionStatus: 'active',
      createdAt: '2026-08-01T10:00:00Z',
      tenureDays: 139,
      totalCustomers: 80,
      totalOrders: 120,
      deliveredOrders: 110,
      totalPayments: 130,
      actionsLast7d: 18,
      actionsPrev7d: 10,
      lastActiveAt: '2026-12-18T10:00:00Z',
      healthStatus: 'growing',
      healthNote: 'Growing · Up from 10 to 18 actions this week',
      suggestedWhatsAppText: 'Hello Ikeja Master Tailors!',
    },
  ],
  upgradeDrivers: [
    {
      source: 'ai_notebook_scan',
      label: 'AI Notebook Scanner Quota',
      intents: 10,
      conversions: 6,
      conversionRatePct: 60,
    },
  ],
  recentUpgrades: [
    {
      id: 'ev-1',
      shopId: 'shop-upgrade-1',
      shopName: 'Victoria Island Bespoke',
      orgId: 'org-upgrade-1',
      source: 'ai_notebook_scan',
      label: 'AI Notebook Scanner Quota',
      status: 'trialing',
      createdAt: '2026-12-18T12:00:00Z',
    },
  ],
};

describe('Admin UserHealthPanel (New User Activation + Established Health)', () => {
  afterEach(() => {
    cleanup();
  });

  it('Rich state: renders activation funnel, filters stuck/activated & cooling/healthy, and triggers WhatsApp + Push Nudge', () => {
    const onTriggerNudge = vi.fn();

    render(<UserHealthPanel userHealth={richHealth} onTriggerNudge={onTriggerNudge} />);

    // Funnel metrics
    expect(screen.getByText('33% activation rate')).toBeTruthy();

    // Default filter shows stuck new users and cooling/dormant established users
    expect(screen.getByText('Kano Royal Cuts')).toBeTruthy();
    expect(screen.queryByText('Lekki Bespoke House')).toBeNull();
    expect(screen.getByText('Abuja Threads')).toBeTruthy();
    expect(screen.queryByText('Ikeja Master Tailors')).toBeNull();

    // WhatsApp link uses direct phone number
    const waLinks = screen.getAllByRole('link', { name: /WhatsApp/i });
    expect(waLinks[0].getAttribute('href')).toContain('wa.me/2348012345678');

    // Triggering Push Nudge passes pre-filled tailored message
    const nudgeBtns = screen.getAllByRole('button', { name: /Nudge/i });
    fireEvent.click(nudgeBtns[0]);
    expect(onTriggerNudge).toHaveBeenCalledWith(
      expect.objectContaining({
        shopId: 'shop-new-1',
        shopName: 'Kano Royal Cuts',
      })
    );

    // Switch to Activated & Healthy tabs
    fireEvent.click(screen.getByRole('tab', { name: /Activated/i }));
    expect(screen.getAllByText('Lekki Bespoke House').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('tab', { name: /Healthy/i }));
    expect(screen.getByText('Ikeja Master Tailors')).toBeTruthy();
  });

  it('Sparse state: renders gracefully with empty telemetry', () => {
    render(<UserHealthPanel userHealth={undefined} onTriggerNudge={vi.fn()} />);

    expect(screen.getByText('All recent signups have activated cleanly.')).toBeTruthy();
    expect(screen.getByText('No established workshops match this filter.')).toBeTruthy();
  });

  it('Edge-case state: falls back to generic wa.me share URL when shopPhone is null and supports searchQuery filtering', () => {
    render(
      <UserHealthPanel
        userHealth={richHealth}
        searchQuery="Lekki"
        onTriggerNudge={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('tab', { name: /All New/i }));
    expect(screen.getAllByText('Lekki Bespoke House').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Kano Royal Cuts')).toBeNull();

    const waLink = screen.getByRole('link', { name: /WhatsApp/i });
    expect(waLink.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/\?text=/);
  });

  it('Upgrade Drivers & 60-char Shop Name cap: renders upgrade attribution and rejects >60 char shop names', () => {
    render(<UserHealthPanel userHealth={richHealth} onTriggerNudge={vi.fn()} />);

    expect(screen.getByText('Upgrade Drivers (What Nudged Users to Pro)')).toBeTruthy();
    expect(screen.getAllByText('AI Notebook Scanner Quota').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('60%')).toBeTruthy();

    expect(normalizeUpgradeSource('order_limit')).toBe('order_limit');
    expect(normalizeUpgradeSource('unknown_garbage')).toBe('billing_page');

    const valid = onboardingSchema.safeParse({
      shopName: 'A'.repeat(MAX_SHOP_NAME_LENGTH),
      businessMode: 'bespoke',
    });
    expect(valid.success).toBe(true);

    const tooLong = onboardingSchema.safeParse({
      shopName: 'A'.repeat(MAX_SHOP_NAME_LENGTH + 1),
      businessMode: 'bespoke',
    });
    expect(tooLong.success).toBe(false);
  });
});
