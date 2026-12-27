// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/contexts/ThemeContext', () => ({
  useTheme: () => ({ preference: 'light', setPreference: vi.fn(), resolvedTheme: 'light' }),
}));

vi.mock('@/app/(admin)/admin/active-users/actions', () => ({
  adminToggleXpSystemAction: vi.fn(async (enabled: boolean) => ({
    success: true,
    isPluggedIn: enabled,
  })),
}));

import AdminShellClient from '@/app/(admin)/admin/AdminShellClient';

describe('AdminShellClient Responsive Control Tower Shell', () => {
  afterEach(() => {
    cleanup();
  });

  it('State 1 (Rich Data): mounts desktop grouped sidebar, top bar controls, and opens/closes mobile slide-out drawer', () => {
    render(
      <AdminShellClient
        adminName="Chinedu Okafor"
        adminEmail="chinedu@mystitchbook.com"
        xpPluggedIn={true}
        envLabel="LIVE"
      >
        <div data-testid="admin-child">Overview Telemetry</div>
      </AdminShellClient>
    );

    // Brand, env pill, and child workspace
    expect(screen.getByText('MyStitchBook')).toBeDefined();
    expect(screen.getByText('Control Tower')).toBeDefined();
    expect(screen.getByText('LIVE')).toBeDefined();
    expect(screen.getByTestId('admin-child')).toBeDefined();

    // Grouped sidebar sections
    expect(screen.getByText('Core Operations')).toBeDefined();
    expect(screen.getByText('Growth & Governance')).toBeDefined();
    expect(screen.getByRole('link', { name: /Tailor Shops/i })).toBeDefined();
    expect(screen.getByRole('link', { name: /Audit Trail/i })).toBeDefined();

    // Mobile slide-out drawer starts closed
    expect(screen.queryByRole('dialog', { name: /Admin navigation/i })).toBeNull();

    // Open mobile navigation drawer
    const openBtn = screen.getByRole('button', { name: /Open navigation menu/i });
    fireEvent.click(openBtn);

    const drawer = screen.getByRole('dialog', { name: /Admin navigation/i });
    expect(drawer).toBeDefined();
    expect(screen.getByText('Quick Controls')).toBeDefined();

    // Close via Escape key
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Admin navigation/i })).toBeNull();
  });

  it('State 2 (Sparse Data): renders cleanly with XP unplugged and minimal child content', () => {
    render(
      <AdminShellClient
        adminName="Admin"
        adminEmail=""
        xpPluggedIn={false}
      >
        <p>Empty state</p>
      </AdminShellClient>
    );

    expect(screen.getByText('DEV / STAGING')).toBeDefined();
    expect(screen.getByText('XP: OFF')).toBeDefined();
    expect(screen.getByText('Empty state')).toBeDefined();

    // Open drawer and close via close button
    fireEvent.click(screen.getByRole('button', { name: /Open navigation menu/i }));
    expect(screen.getByRole('dialog', { name: /Admin navigation/i })).toBeDefined();

    const closeButtons = screen.getAllByRole('button', { name: /Close navigation menu/i });
    fireEvent.click(closeButtons[0]);
    expect(screen.queryByRole('dialog', { name: /Admin navigation/i })).toBeNull();
  });

  it('State 3 (Edge-Case Data): safely handles blank admin name/email with fallback avatar initial and label', () => {
    render(
      <AdminShellClient
        adminName=""
        adminEmail=""
        xpPluggedIn={false}
        envLabel="STAGING"
      >
        <div>Edge content</div>
      </AdminShellClient>
    );

    expect(screen.getByText('Platform Admin')).toBeDefined();
    expect(screen.getByText('A')).toBeDefined();
    expect(screen.getByText('STAGING')).toBeDefined();
  });
});

