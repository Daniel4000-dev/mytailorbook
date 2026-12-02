/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import CustomersSkeleton from '@/app/(app)/customers/_components/CustomersSkeleton';
import CustomersLoading from '@/app/(app)/customers/loading';
import NavigationGuard from '@/components/layout/NavigationGuard/NavigationGuard';
import {
  claimSingleFlightNavigation,
  clearPendingNavigation,
  getPendingNavigation,
} from '@/lib/navigationGuard';

let mockPathname = '/dashboard';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
}));

describe('CustomersSkeleton & CustomersLoading UI Parity', () => {
  afterEach(() => {
    cleanup();
  });

  it('Rich State: CustomersSkeleton mirrors the 4-metric kpiGrid, searchBarRow, genderSegment, styleLeadRail, and 6 customerFeed rows', () => {
    const { container } = render(<CustomersSkeleton />);

    expect(screen.getByTestId('customers-skeleton')).toBeTruthy();

    // Must render 4 KPI cards matching Total Clients, In Production, Ready for Pickup, Owing Balance
    const kpiGrid = container.querySelector('[class*="kpiGrid"]');
    expect(kpiGrid).toBeTruthy();
    const kpiCards = container.querySelectorAll('[class*="kpiCard"]');
    expect(kpiCards.length).toBe(4);

    // Must render searchBarRow with searchBarPill + genderSegment
    expect(container.querySelector('[class*="searchBarRow"]')).toBeTruthy();
    expect(container.querySelector('[class*="searchBarPill"]')).toBeTruthy();
    expect(container.querySelector('[class*="genderSegment"]')).toBeTruthy();

    // Must render styleLeadRail and 6 customerRow entries inside customerFeed
    expect(container.querySelector('[class*="styleLeadRail"]')).toBeTruthy();
    expect(container.querySelector('[class*="customerFeed"]')).toBeTruthy();
    const rows = container.querySelectorAll('[class*="customerRow"]');
    expect(rows.length).toBe(6);

    // Must NOT render legacy table or old 2-card statsContainer markup
    expect(container.querySelector('table')).toBeNull();
    expect(container.querySelector('[class*="statsContainer"]')).toBeNull();
  });

  it('Sparse State: route-level CustomersLoading reuses CustomersSkeleton directly for seamless Suspense handoff', () => {
    const { container } = render(<CustomersLoading />);
    expect(screen.getByTestId('customers-skeleton')).toBeTruthy();
    expect(container.querySelectorAll('[class*="kpiCard"]').length).toBe(4);
    expect(container.querySelectorAll('[class*="customerRow"]').length).toBe(6);
  });
});

describe('PWA Single-Flight NavigationGuard', () => {
  beforeEach(() => {
    mockPathname = '/dashboard';
    clearPendingNavigation();
  });

  afterEach(() => {
    cleanup();
    clearPendingNavigation();
  });

  it('Rich Flow: registers strictly ONE click for a target page and blocks rapid duplicate taps until route commits', () => {
    const navClicks: string[] = [];

    const { rerender } = render(
      <div>
        <NavigationGuard />
        <a
          href="/customers"
          data-testid="customers-link"
          onClick={(e) => {
            e.preventDefault();
            navClicks.push('/customers');
          }}
        >
          Customers
        </a>
        <a
          href="/dashboard"
          data-testid="dashboard-link"
          onClick={(e) => {
            e.preventDefault();
            navClicks.push('/dashboard');
          }}
        >
          Dashboard
        </a>
      </div>
    );

    const customersLink = screen.getByTestId('customers-link');
    const dashboardLink = screen.getByTestId('dashboard-link');

    // Tapping the already-active route (/dashboard) registers ZERO navigations
    fireEvent.click(dashboardLink);
    expect(navClicks).toEqual([]);

    // First tap on /customers registers ONE navigation
    fireEvent.click(customersLink);
    expect(navClicks).toEqual(['/customers']);
    expect(getPendingNavigation()?.href).toBe('/customers');

    // Rapid second & third taps while /customers is still in-flight are suppressed
    fireEvent.click(customersLink);
    fireEvent.click(customersLink);
    expect(navClicks).toEqual(['/customers']);

    // Once /customers commits, pending navigation clears immediately
    mockPathname = '/customers';
    rerender(
      <div>
        <NavigationGuard />
        <a
          href="/customers"
          data-testid="customers-link"
          onClick={(e) => {
            e.preventDefault();
            navClicks.push('/customers');
          }}
        >
          Customers
        </a>
        <a
          href="/dashboard"
          data-testid="dashboard-link"
          onClick={(e) => {
            e.preventDefault();
            navClicks.push('/dashboard');
          }}
        >
          Dashboard
        </a>
      </div>
    );

    expect(getPendingNavigation()).toBeNull();

    // Now navigating to /dashboard works immediately on first tap
    fireEvent.click(screen.getByTestId('dashboard-link'));
    expect(navClicks).toEqual(['/customers', '/dashboard']);
  });

  it('Edge-Case State: external links, tel/mailto links, and lock-window expiration never break navigation', () => {
    const externalClicks: string[] = [];

    render(
      <div>
        <NavigationGuard />
        <a
          href="tel:+2348012345678"
          data-testid="tel-link"
          onClick={(e) => {
            e.preventDefault();
            externalClicks.push('tel');
          }}
        >
          Call
        </a>
        <a
          href="https://wa.me/2348012345678"
          target="_blank"
          rel="noopener noreferrer"
          data-testid="wa-link"
          onClick={(e) => {
            e.preventDefault();
            externalClicks.push('wa');
          }}
        >
          WhatsApp
        </a>
      </div>
    );

    fireEvent.click(screen.getByTestId('tel-link'));
    fireEvent.click(screen.getByTestId('tel-link'));
    fireEvent.click(screen.getByTestId('wa-link'));
    expect(externalClicks).toEqual(['tel', 'tel', 'wa']);

    // Lock expires cleanly after 2500ms if a slow/failed route never commits
    const t0 = 1_000_000;
    expect(claimSingleFlightNavigation('/production', '/dashboard', '', t0)).toBe(true);
    expect(claimSingleFlightNavigation('/production', '/dashboard', '', t0 + 500)).toBe(false);
    expect(claimSingleFlightNavigation('/production', '/dashboard', '', t0 + 2600)).toBe(true);
  });
});
