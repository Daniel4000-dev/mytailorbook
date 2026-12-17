// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { ToastProvider } from '@/contexts/ToastContext';

vi.mock('server-only', () => ({}));

const mockAddCustomer = vi.fn();
const mockUpdateCustomerMeasurements = vi.fn();
const mockUpdateCustomerProfile = vi.fn();

const EXISTING_CUSTOMERS = [
  {
    id: 'cust-existing-1',
    shopId: 'shop-1',
    fullName: 'Alhaji Musa',
    whatsappNumber: '+2348011112222',
    gender: 'male' as const,
    measurements: { chest: 40 },
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    currentShop: { id: 'shop-1', name: 'Wuse II Bespoke' },
    customers: EXISTING_CUSTOMERS,
    addCustomer: (...args: unknown[]) => mockAddCustomer(...args),
    updateCustomerMeasurements: (...args: unknown[]) => mockUpdateCustomerMeasurements(...args),
    updateCustomerProfile: (...args: unknown[]) => mockUpdateCustomerProfile(...args),
  }),
}));

vi.mock('@/lib/compressImage', () => ({
  compressImage: async (file: File) => file,
}));

const mockScanNotebookPageAction = vi.fn();
const mockRecordNotebookImportAction = vi.fn();
const mockSearchNotebookScansAction = vi.fn();
const mockGetSmartCaptureQuotaAction = vi.fn();

vi.mock('@/app/actions/notebookImport', () => ({
  scanNotebookPageAction: (...args: unknown[]) => mockScanNotebookPageAction(...args),
  recordNotebookImportAction: (...args: unknown[]) => mockRecordNotebookImportAction(...args),
  searchNotebookScansAction: (...args: unknown[]) => mockSearchNotebookScansAction(...args),
  getSmartCaptureQuotaAction: (...args: unknown[]) => mockGetSmartCaptureQuotaAction(...args),
}));

import {
  normalizeRawExtractionPayload,
  parseTailorNumber,
  resolveNotebookProviderConfig,
} from '@/lib/ai/notebookExtractor';
import ScanNotebookSheet from '@/app/(app)/customers/_components/ScanNotebookSheet';

describe('AI Notebook Migration: Swappable Provider & ScanNotebookSheet Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAddCustomer.mockResolvedValue({
      id: 'cust-new-1',
      fullName: 'Chidi Obi',
      whatsappNumber: '+2348099998888',
      gender: 'male',
    });
    mockUpdateCustomerMeasurements.mockResolvedValue(undefined);
    mockUpdateCustomerProfile.mockResolvedValue(undefined);
    mockRecordNotebookImportAction.mockResolvedValue({ success: true });
    mockSearchNotebookScansAction.mockResolvedValue({ scans: [] });
    mockGetSmartCaptureQuotaAction.mockResolvedValue({
      success: true,
      quota: {
        tier: 'free',
        dailyUsed: 0,
        dailyLimit: 4,
        dailyRemaining: 4,
        monthlyUsed: 1,
        monthlyLimit: 8,
        monthlyRemaining: 7,
        remaining: 4,
        canCapture: true,
        blockedReason: null,
      },
    });
  });

  afterEach(() => {
    cleanup();
    delete process.env.AI_NOTEBOOK_PROVIDER;
    delete process.env.AI_NOTEBOOK_MODEL;
    delete process.env.OPENAI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
  });

  it('Provider Swappability & Shorthand Normalizer: switches providers via env and parses Nigerian tailor shorthand & fractions', () => {
    expect(resolveNotebookProviderConfig().provider).toBe('gemini');
    expect(resolveNotebookProviderConfig().model).toBe('gemini-2.5-flash-lite');

    process.env.AI_NOTEBOOK_PROVIDER = 'openai';
    process.env.AI_NOTEBOOK_MODEL = 'gpt-4o-mini';
    process.env.OPENAI_API_KEY = 'sk-test';
    const openAiCfg = resolveNotebookProviderConfig();
    expect(openAiCfg.provider).toBe('openai');
    expect(openAiCfg.model).toBe('gpt-4o-mini');

    process.env.AI_NOTEBOOK_PROVIDER = 'anthropic';
    delete process.env.AI_NOTEBOOK_MODEL;
    process.env.ANTHROPIC_API_KEY = 'ant-test';
    const claudeCfg = resolveNotebookProviderConfig();
    expect(claudeCfg.provider).toBe('anthropic');
    expect(claudeCfg.model).toContain('claude');

    expect(parseTailorNumber('17½')).toBe(17.5);
    expect(parseTailorNumber('25 1/2')).toBe(25.5);

    const normalized = normalizeRawExtractionPayload(
      JSON.stringify({
        pageNumber: '14',
        clients: [
          {
            fullName: 'Alhaji Musa',
            phone: '08011112222',
            gender: 'male',
            measurements: { Sh: '18½', SL: '25 1/2', Ch: 42, Tr: '41', Lap: '24' },
            notes: 'Prefers loose cuff',
            lowConfidenceFields: ['Ch'],
          },
        ],
      })
    );

    expect(normalized.pageNumber).toBe('14');
    expect(normalized.clients[0].measurements).toEqual({
      shoulder: 18.5,
      sleeveLength: 25.5,
      chest: 42,
      trouserLength: 41,
      thigh: 24,
    });
    expect(normalized.clients[0].lowConfidenceFields).toContain('chest');
  });

  it('State 1 (Rich Data): scans multi-client page, highlights amber confidence flag, detects duplicate client, and imports verified records', async () => {
    mockScanNotebookPageAction.mockResolvedValue({
      success: true,
      scanId: 'scan-001',
      imageUrl: 'https://storage.example/notebook-page-14.jpg',
      notebookLabel: 'Blue Hardcover',
      pageNumber: '14',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      clients: [
        {
          fullName: 'Alhaji Musa',
          phone: '08011112222',
          gender: 'male',
          measurements: { chest: 43, shoulder: 18.5 },
          notes: 'Agbada fit',
          lowConfidenceFields: ['chest'],
        },
        {
          fullName: 'Chidi Obi',
          phone: '+2348099998888',
          gender: 'male',
          measurements: { waist: 34, trouserLength: 41 },
          notes: '',
          lowConfidenceFields: [],
        },
      ],
    });

    const { container } = render(
      <ToastProvider>
        <ScanNotebookSheet isOpen={true} onClose={vi.fn()} />
      </ToastProvider>
    );

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const mockFile = new File(['fake-image'], 'page14.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [mockFile] } });

    await waitFor(() => {
      expect(screen.getByText(/2 clients detected/i)).toBeDefined();
      expect(screen.getByText(/Matches existing client/i)).toBeDefined();
      expect(screen.getByText(/Verify digit/i)).toBeDefined();
    });

    // Confirm and import both clients (1 update + 1 create)
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Import \(2\)/i }));

    await waitFor(() => {
      expect(mockUpdateCustomerMeasurements).toHaveBeenCalledTimes(1);
      expect(mockUpdateCustomerProfile).toHaveBeenCalledTimes(1);
      expect(mockAddCustomer).toHaveBeenCalledTimes(1);
      expect(mockRecordNotebookImportAction).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/2 Clients Migrated Safely/i)).toBeDefined();
    });
  });

  it('State 2 (Sparse Data / Searchable Archive): searches by client name and opens exact handwritten page', async () => {
    mockSearchNotebookScansAction.mockResolvedValue({
      scans: [
        {
          id: 'scan-arch-1',
          shopId: 'shop-1',
          notebookLabel: 'Blue Hardcover',
          pageNumber: '14',
          imageStoragePath: 'shop-1/scan-arch-1.jpg',
          imageUrl: 'https://storage.example/page-14.jpg',
          provider: 'gemini',
          model: 'gemini-2.5-flash',
          status: 'imported',
          extractedNames: ['Alhaji Musa'],
          clientsDetectedCount: 1,
          clientsImportedCount: 1,
          importedCustomerIds: ['cust-existing-1'],
          createdAt: '2026-12-10T10:00:00.000Z',
        },
      ],
    });

    render(
      <ToastProvider>
        <ScanNotebookSheet isOpen={true} onClose={vi.fn()} initialTab="archive" />
      </ToastProvider>
    );

    const searchInput = screen.getByRole('searchbox', { name: /Search notebook archive/i });
    fireEvent.change(searchInput, { target: { value: 'Alhaji Musa' } });

    await waitFor(() => {
      expect(screen.getByText(/Blue Hardcover · Page 14/i)).toBeDefined();
      expect(screen.getByText('Alhaji Musa')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: /Open Page/i }));
    expect(screen.getByRole('dialog', { name: /Original notebook page/i })).toBeDefined();
  });

  it('State 3 (Edge-Case Data): displays graceful error alert when AI extraction fails or image is unreadable', async () => {
    mockScanNotebookPageAction.mockResolvedValue({
      success: false,
      error: 'AI notebook scanner is not configured yet (GEMINI_API_KEY is missing on the server).',
    });

    const { container } = render(
      <ToastProvider>
        <ScanNotebookSheet isOpen={true} onClose={vi.fn()} />
      </ToastProvider>
    );

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const mockFile = new File(['blurry'], 'blurry.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [mockFile] } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeDefined();
      expect(screen.getByText(/GEMINI_API_KEY is missing/i)).toBeDefined();
    });
  });

  it('Smart Captures Quota & Load Failed Handling: shows 0-left upgrade fallback and translates Safari Load failed errors', async () => {
    const onAddManually = vi.fn();
    mockGetSmartCaptureQuotaAction.mockResolvedValueOnce({
      success: true,
      quota: {
        tier: 'free',
        dailyUsed: 4,
        dailyLimit: 4,
        dailyRemaining: 0,
        monthlyUsed: 8,
        monthlyLimit: 8,
        monthlyRemaining: 0,
        remaining: 0,
        canCapture: false,
        blockedReason: 'monthly_limit',
      },
    });

    render(
      <ToastProvider>
        <ScanNotebookSheet isOpen={true} onClose={vi.fn()} onAddManually={onAddManually} />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/0 of 8 Smart Captures left this month/i)).toBeDefined();
      expect(screen.getAllByText(/Upgrade to Pro/i).length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('button', { name: /Add Client Manually/i }));
    expect(onAddManually).toHaveBeenCalledTimes(1);

    cleanup();

    // Verify Safari "Load failed" network error translates to a clear message
    mockScanNotebookPageAction.mockRejectedValueOnce(new TypeError('Load failed'));
    render(
      <ToastProvider>
        <ScanNotebookSheet isOpen={true} onClose={vi.fn()} />
      </ToastProvider>
    );

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(['img'], 'page.jpg', { type: 'image/jpeg' })] },
    });

    await waitFor(() => {
      expect(screen.getByText(/Upload timed out or connection dropped/i)).toBeDefined();
    });
  });
});
