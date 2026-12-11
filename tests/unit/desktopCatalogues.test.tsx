// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { ToastProvider } from '@/contexts/ToastContext';

vi.mock('server-only', () => ({}));

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/catalogues',
  useSearchParams: () => new URLSearchParams(),
}));

const mockShopState = {
  currentShop: {
    id: 'shop-cat-01',
    name: 'Savile Lagos',
    slug: 'savile-lagos',
    subscriptionStatus: 'active',
  } as Record<string, unknown> | null,
};

vi.mock('@/contexts/DataContext', () => ({
  useData: () => mockShopState,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1', email: 'tailor@savile.ng' } }),
}));

const mockGetCataloguesAction = vi.fn();
const mockCreateCatalogueAction = vi.fn();
vi.mock('@/app/actions/catalogues', () => ({
  getCataloguesAction: (...args: unknown[]) => mockGetCataloguesAction(...args),
  createCatalogueAction: (...args: unknown[]) => mockCreateCatalogueAction(...args),
}));

vi.mock('@/lib/catalogueCache', () => ({
  getCachedCatalogues: () => null,
  setCachedCatalogues: vi.fn(),
}));

import CataloguesPage from '@/app/(app)/catalogues/page';

describe('Desktop Lookbook Hub (/catalogues) Integration Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockShopState.currentShop = {
      id: 'shop-cat-01',
      name: 'Savile Lagos',
      slug: 'savile-lagos',
      subscriptionStatus: 'active',
    };
  });

  afterEach(() => {
    cleanup();
  });

  it('State 1 (Rich Data): renders executive header, filters albums via desktop search, sorts by photo count, and switches to All Inspirations stream', async () => {
    mockGetCataloguesAction.mockResolvedValue([
      {
        id: 'cat-1',
        shopId: 'shop-cat-01',
        title: 'Royal Agbada',
        createdAt: '2026-12-01T10:00:00.000Z',
        photos: [
          { id: 'p-1', catalogueId: 'cat-1', imageUrl: '/img/agbada-1.jpg', createdAt: '2026-12-01T10:00:00.000Z' },
        ],
      },
      {
        id: 'cat-2',
        shopId: 'shop-cat-01',
        title: 'Senator Styles',
        createdAt: '2026-12-02T10:00:00.000Z',
        photos: [
          { id: 'p-2', catalogueId: 'cat-2', imageUrl: '/img/senator-1.jpg', createdAt: '2026-12-02T10:00:00.000Z' },
          { id: 'p-3', catalogueId: 'cat-2', imageUrl: '/img/senator-2.jpg', createdAt: '2026-12-02T10:05:00.000Z' },
        ],
      },
    ]);

    render(
      <ToastProvider>
        <CataloguesPage />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Royal Agbada')).toBeDefined();
      expect(screen.getByText('Senator Styles')).toBeDefined();
    });

    // Desktop search filters albums cleanly
    const searchInput = screen.getByRole('searchbox', { name: /Search lookbook albums/i });
    fireEvent.change(searchInput, { target: { value: 'Senator' } });

    expect(screen.getByText('Senator Styles')).toBeDefined();
    expect(screen.queryByText('Royal Agbada')).toBeNull();

    // Unmatched search shows clear empty state & Clear Search button
    fireEvent.change(searchInput, { target: { value: 'Nonexistent Gown' } });
    expect(screen.getByText(/No albums matching "Nonexistent Gown"/i)).toBeDefined();

    fireEvent.click(screen.getAllByRole('button', { name: /Clear Search/i })[0]);
    expect(screen.getByText('Royal Agbada')).toBeDefined();
    expect(screen.getByText('Senator Styles')).toBeDefined();

    // Sort by Most Looks
    const sortSelect = screen.getByRole('combobox', { name: /Sort lookbooks/i });
    fireEvent.change(sortSelect, { target: { value: 'photos' } });
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings[0]).toBe('Senator Styles');

    // Switch to All Inspirations stream
    fireEvent.click(screen.getByRole('button', { name: /All Inspirations/i }));
    expect(screen.getByText('7.0 yds')).toBeDefined();
  });

  it('State 2 (Sparse Data): renders empty catalog state with preset chips when shop has no albums', async () => {
    mockGetCataloguesAction.mockResolvedValue([]);

    render(
      <ToastProvider>
        <CataloguesPage />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Your Style Catalog is Empty')).toBeDefined();
      expect(screen.getByRole('button', { name: /Royal Agbada/i })).toBeDefined();
    });
  });

  it('State 3 (Edge-Case Data): gracefully handles failed fetch and null shop without crashing', async () => {
    mockShopState.currentShop = null;
    mockGetCataloguesAction.mockRejectedValue(new Error('Network offline'));

    render(
      <ToastProvider>
        <CataloguesPage />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Curate Your Signature Craft')).toBeDefined();
      expect(screen.getByText('Your Style Catalog is Empty')).toBeDefined();
    });
  });
});
