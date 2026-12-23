'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import BottomSheet from '@/components/ui/BottomSheet/BottomSheet';
import Symbol from '@/components/ui/Symbol/Symbol';
import { useData } from '@/contexts/DataContext';
import { useToast } from '@/contexts/ToastContext';
import { compressImage } from '@/lib/compressImage';
import { notifyIfOffline } from '@/lib/offline/requireOnline';
import { normalizePhone } from '@/lib/formatters';
import { validatePhoneNumber } from '@/lib/phoneValidation';
import {
  scanNotebookPageAction,
  recordNotebookImportAction,
  searchNotebookScansAction,
  getSmartCaptureQuotaAction,
  type NotebookScanRecord,
  type SmartCaptureQuotaStatus,
} from '@/app/actions/notebookImport';
import type { ExtractedNotebookClient } from '@/lib/ai/notebookExtractor';
import type { Customer, Measurements } from '@/lib/types';
import styles from './ScanNotebookSheet.module.css';

interface ScanNotebookSheetProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'scan' | 'archive';
  onImported?: (count: number) => void;
  onAddManually?: () => void;
}

interface EditableClientDraft {
  draftId: string;
  selected: boolean;
  fullName: string;
  phone: string;
  gender: 'male' | 'female';
  measurements: Record<string, string>;
  notes: string;
  lowConfidenceFields: string[];
  matchedCustomerId: string | null;
  matchedCustomerName: string | null;
  mergeMode: 'update' | 'create';
}

const MEASUREMENT_LABELS: Record<string, string> = {
  neck: 'Neck',
  shoulder: 'Shoulder',
  chest: 'Chest',
  bust: 'Bust',
  underBust: 'Under Bust',
  waist: 'Waist',
  stomach: 'Stomach',
  hips: 'Hips',
  armhole: 'Armhole',
  bicep: 'Bicep',
  sleeveLength: 'Sleeve Length',
  shortSleeve: 'Short Sleeve',
  roundSleeve: 'Round Sleeve',
  wrist: 'Wrist',
  halfLength: 'Half Length',
  shirtLength: 'Top / Shirt Length',
  kaftanLength: 'Kaftan / Agbada Length',
  dressLength: 'Dress Length',
  gownLength: 'Gown Length',
  trouserLength: 'Trouser Length',
  skirtLength: 'Skirt Length',
  inseam: 'Inseam',
  thigh: 'Thigh / Lap',
  knee: 'Knee',
  ankle: 'Ankle / Bottom',
};

function findExistingCustomerMatch(
  customers: Customer[],
  fullName: string,
  phone: string
): Customer | null {
  const cleanDigits = normalizePhone(phone || '').replace(/\D/g, '');
  if (cleanDigits.length >= 10) {
    const tail = cleanDigits.slice(-10);
    const byPhone = customers.find((c) => {
      const dbDigits = normalizePhone(c.whatsappNumber || '').replace(/\D/g, '');
      return dbDigits.length >= 10 && dbDigits.slice(-10) === tail;
    });
    if (byPhone) return byPhone;
  }

  const normalizedName = fullName.trim().toLowerCase();
  if (normalizedName && normalizedName !== 'unnamed client') {
    const byName = customers.find(
      (c) => c.fullName.trim().toLowerCase() === normalizedName
    );
    if (byName) return byName;
  }
  return null;
}

function incrementPageNumber(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/^(.*?)(\d+)$/);
  if (!match) return '';
  return `${match[1]}${Number(match[2]) + 1}`;
}

export default function ScanNotebookSheet({
  isOpen,
  onClose,
  initialTab = 'scan',
  onImported,
  onAddManually,
}: ScanNotebookSheetProps) {
  const {
    currentShop,
    customers,
    addCustomer,
    updateCustomerMeasurements,
    updateCustomerProfile,
  } = useData();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<'scan' | 'archive'>(initialTab);
  const [notebookLabel, setNotebookLabel] = useState('');
  const [pageNumber, setPageNumber] = useState('');
  const [editingBookMeta, setEditingBookMeta] = useState(false);

  // Scan & Verify state
  const [scanning, setScanning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [scanError, setScanError] = useState('');
  const [activeScanId, setActiveScanId] = useState<string | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [providerBadge, setProviderBadge] = useState<string>('');
  const [drafts, setDrafts] = useState<EditableClientDraft[]>([]);
  const [importedSummary, setImportedSummary] = useState<{ count: number; label: string } | null>(null);
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);

  // Archive search state
  const [archiveQuery, setArchiveQuery] = useState('');
  const [archiveScans, setArchiveScans] = useState<NotebookScanRecord[]>([]);
  const [archiveLoading, setArchiveLoading] = useState(false);

  // Shared Smart Captures quota state (Notebook Scan + AI Voice)
  const [quota, setQuota] = useState<SmartCaptureQuotaStatus | null>(null);

  const loadQuota = useCallback(async () => {
    if (!currentShop?.id) return;
    try {
      const res = await getSmartCaptureQuotaAction(currentShop.id);
      if (res.success && res.quota) {
        setQuota(res.quota);
      }
    } catch {
      // Non-fatal: server still enforces quota during scan
    }
  }, [currentShop?.id]);

  useEffect(() => {
    if (isOpen) {
      loadQuota();
    }
  }, [isOpen, loadQuota]);

  const loadArchive = useCallback(
    async (query: string) => {
      if (!currentShop?.id) return;
      setArchiveLoading(true);
      try {
        const res = await searchNotebookScansAction({
          shopId: currentShop.id,
          query,
          limit: 30,
        });
        setArchiveScans(res.scans || []);
      } catch {
        setArchiveScans([]);
      } finally {
        setArchiveLoading(false);
      }
    },
    [currentShop?.id]
  );

  useEffect(() => {
    if (isOpen && tab === 'archive') {
      const t = setTimeout(() => {
        loadArchive(archiveQuery);
      }, 180);
      return () => clearTimeout(t);
    }
  }, [isOpen, tab, archiveQuery, loadArchive]);

  const resetCurrentScan = (keepBookMeta = false) => {
    setActiveScanId(null);
    setPreviewImageUrl(null);
    setDrafts([]);
    setScanError('');
    setImportedSummary(null);
    setProviderBadge('');
    setEditingBookMeta(false);
    if (keepBookMeta) {
      setPageNumber((prev) => incrementPageNumber(prev));
    } else {
      setNotebookLabel('');
      setPageNumber('');
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile || !currentShop?.id) return;
    if (notifyIfOffline(showToast, 'AI Notebook Scan')) {
      e.target.value = '';
      return;
    }

    setScanError('');
    setImportedSummary(null);
    setScanning(true);

    try {
      const compressed = await compressImage(rawFile, {
        maxDimension: 1024,
        quality: 0.72,
        forceJpeg: true,
      });
      const formData = new FormData();
      formData.append('shopId', currentShop.id);
      formData.append('file', compressed);
      if (notebookLabel.trim()) formData.append('notebookLabel', notebookLabel.trim());
      if (pageNumber.trim()) formData.append('pageNumber', pageNumber.trim());

      const res = await scanNotebookPageAction(formData);
      if (res.quota) {
        setQuota(res.quota);
      }
      if (!res.success) {
        setScanError(res.error || 'Could not read this notebook page. Try a clearer photo.');
        if (res.imageUrl) setPreviewImageUrl(res.imageUrl);
        return;
      }

      setActiveScanId(res.scanId || null);
      setPreviewImageUrl(res.imageUrl || null);
      if (res.notebookLabel && !notebookLabel.trim()) {
        setNotebookLabel(res.notebookLabel);
      }
      if (res.pageNumber) {
        setPageNumber(res.pageNumber);
      }
      if (res.provider && res.model) {
        setProviderBadge(`${res.provider} · ${res.model}`);
      }

      const extractedClients: ExtractedNotebookClient[] = res.clients || [];
      if (extractedClients.length === 0) {
        setScanError('No client measurements were detected on this page. Try a closer, well-lit photo.');
        return;
      }

      const nextDrafts: EditableClientDraft[] = extractedClients.map((client, idx) => {
        const match = findExistingCustomerMatch(customers, client.fullName, client.phone);
        const measurementsStr: Record<string, string> = {};
        for (const [k, v] of Object.entries(client.measurements || {})) {
          if (typeof v === 'number' && Number.isFinite(v)) {
            measurementsStr[k] = String(v);
          }
        }
        return {
          draftId: `draft-${idx}-${Date.now()}`,
          selected: true,
          fullName: client.fullName,
          phone: client.phone,
          gender: client.gender,
          measurements: measurementsStr,
          notes: client.notes,
          lowConfidenceFields: client.lowConfidenceFields || [],
          matchedCustomerId: match?.id ?? null,
          matchedCustomerName: match?.fullName ?? null,
          mergeMode: match ? 'update' : 'create',
        };
      });

      setDrafts(nextDrafts);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      const lower = rawMsg.toLowerCase();
      if (lower.includes('load failed') || lower.includes('failed to fetch') || lower.includes('network')) {
        setScanError(
          'Upload timed out or connection dropped while scanning. Check your internet and try again with a well-lit photo.'
        );
      } else {
        setScanError(rawMsg || 'Failed to scan notebook page. Please try again.');
      }
    } finally {
      setScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateDraft = (draftId: string, patch: Partial<EditableClientDraft>) => {
    setDrafts((prev) => prev.map((d) => (d.draftId === draftId ? { ...d, ...patch } : d)));
  };

  const updateDraftMeasurement = (draftId: string, key: string, value: string) => {
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.draftId !== draftId) return d;
        return {
          ...d,
          measurements: { ...d.measurements, [key]: value },
          lowConfidenceFields: d.lowConfidenceFields.filter((f) => f !== key),
        };
      })
    );
  };

  const removeDraftMeasurement = (draftId: string, key: string) => {
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.draftId !== draftId) return d;
        const nextM = { ...d.measurements };
        delete nextM[key];
        return { ...d, measurements: nextM };
      })
    );
  };

  const handleConfirmImport = async () => {
    if (!currentShop?.id) return;
    const selectedDrafts = drafts.filter((d) => d.selected && d.fullName.trim().length > 0);
    if (selectedDrafts.length === 0) {
      showToast('Select at least one client with a name to import', 'error');
      return;
    }

    setImporting(true);
    try {
      const importedPayload: Array<{
        customerId: string;
        fullName: string;
        phone: string;
        gender: 'male' | 'female';
        measurements: Record<string, number>;
        notes?: string;
        action: 'created' | 'updated';
      }> = [];

      for (const draft of selectedDrafts) {
        const parsedMeasurements: Measurements = {};
        for (const [k, rawVal] of Object.entries(draft.measurements)) {
          const num = Number(rawVal);
          if (Number.isFinite(num) && num > 0) {
            (parsedMeasurements as Record<string, number>)[k] = num;
          }
        }

        const sourceTag = [
          notebookLabel.trim() ? `Notebook: ${notebookLabel.trim()}` : '',
          pageNumber.trim() ? `Page ${pageNumber.trim()}` : '',
        ]
          .filter(Boolean)
          .join(' · ');

        const trimmedPhone = draft.phone.trim();
        const phoneCheck = trimmedPhone ? validatePhoneNumber(trimmedPhone) : { isValid: true };
        const safeWhatsappNumber = trimmedPhone && phoneCheck.isValid ? trimmedPhone : '';
        const unverifiedPhoneNote =
          trimmedPhone && !phoneCheck.isValid ? `Phone from notebook (verify): ${trimmedPhone}` : '';

        const combinedNotes = [
          draft.notes.trim(),
          unverifiedPhoneNote,
          sourceTag ? `[${sourceTag}]` : '',
        ]
          .filter(Boolean)
          .join(' | ');

        if (draft.matchedCustomerId && draft.mergeMode === 'update') {
          const existing = customers.find((c) => c.id === draft.matchedCustomerId);
          await updateCustomerMeasurements(draft.matchedCustomerId, {
            ...(existing?.measurements || {}),
            ...parsedMeasurements,
          });
          if (combinedNotes) {
            await updateCustomerProfile(draft.matchedCustomerId, {
              measurementNotes: combinedNotes,
            });
          }
          importedPayload.push({
            customerId: draft.matchedCustomerId,
            fullName: draft.fullName.trim(),
            phone: safeWhatsappNumber || existing?.whatsappNumber || '',
            gender: draft.gender,
            measurements: parsedMeasurements as Record<string, number>,
            notes: combinedNotes,
            action: 'updated',
          });
        } else {
          const created = await addCustomer({
            fullName: draft.fullName.trim(),
            whatsappNumber: safeWhatsappNumber,
            gender: draft.gender,
            measurements: Object.keys(parsedMeasurements).length > 0 ? parsedMeasurements : undefined,
            measurementsUpdatedAt:
              Object.keys(parsedMeasurements).length > 0 ? new Date().toISOString() : undefined,
            measurementNotes: combinedNotes || undefined,
          });
          importedPayload.push({
            customerId: created.id,
            fullName: created.fullName,
            phone: created.whatsappNumber,
            gender: created.gender,
            measurements: parsedMeasurements as Record<string, number>,
            notes: combinedNotes,
            action: 'created',
          });
        }
      }

      if (activeScanId) {
        await recordNotebookImportAction({
          scanId: activeScanId,
          shopId: currentShop.id,
          notebookLabel: notebookLabel.trim() || null,
          pageNumber: pageNumber.trim() || null,
          importedClients: importedPayload,
        });
      }

      const summaryLabel = [notebookLabel.trim(), pageNumber.trim() ? `Page ${pageNumber.trim()}` : '']
        .filter(Boolean)
        .join(' · ');

      setImportedSummary({
        count: importedPayload.length,
        label: summaryLabel || 'Notebook Archive',
      });
      setDrafts([]);
      showToast(
        `${importedPayload.length} ${importedPayload.length === 1 ? 'client' : 'clients'} migrated from notebook`,
        'success'
      );
      onImported?.(importedPayload.length);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not complete client import',
        'error'
      );
    } finally {
      setImporting(false);
    }
  };

  const selectedCount = drafts.filter((d) => d.selected).length;

  return (
    <>
      <BottomSheet
        isOpen={isOpen}
        onClose={onClose}
        title="AI Notebook Migration"
        variant="panel"
        footer={
          tab === 'scan' && drafts.length > 0 ? (
            <div className={styles.footerBar}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => resetCurrentScan(false)}
                disabled={importing}
              >
                Retake Photo
              </button>
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={handleConfirmImport}
                disabled={importing || selectedCount === 0}
              >
                <Symbol name="check_circle" size={16} />
                <span>
                  {importing
                    ? 'Saving Clients...'
                    : `Confirm & Import (${selectedCount})`}
                </span>
              </button>
            </div>
          ) : undefined
        }
      >
        <div className={styles.wrap}>
          {/* Mode Switcher: Scan New Page vs Searchable Notebook Archive */}
          <div className={styles.tabBar} role="tablist" aria-label="Notebook scanner sections">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'scan'}
              className={`${styles.tabBtn} ${tab === 'scan' ? styles.tabBtnActive : ''}`}
              onClick={() => setTab('scan')}
            >
              <Symbol name="photo_camera" size={15} />
              <span>Scan Page</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'archive'}
              className={`${styles.tabBtn} ${tab === 'archive' ? styles.tabBtnActive : ''}`}
              onClick={() => setTab('archive')}
            >
              <Symbol name="menu_book" size={15} />
              <span>Notebook Archive</span>
            </button>
          </div>

          {tab === 'scan' && (
            <div className={styles.scanSection}>
              {quota && (
                <div
                  className={`${styles.quotaStrip} ${!quota.canCapture ? styles.quotaStripDepleted : ''}`}
                  role="status"
                >
                  <div className={styles.quotaStripLeft}>
                    <Symbol name={quota.canCapture ? 'auto_awesome' : 'lock'} size={15} />
                    <span>
                      {!quota.canCapture
                        ? quota.blockedReason === 'monthly_limit' && quota.monthlyLimit !== null
                          ? `0 of ${quota.monthlyLimit} Smart Captures left this month`
                          : `Daily Smart Capture limit (${quota.dailyLimit}/day) reached — resets in 24h`
                        : quota.monthlyLimit !== null
                          ? `${quota.remaining} of ${quota.monthlyLimit} Smart Captures left this month (max ${quota.dailyLimit}/day)`
                          : `${quota.remaining} of ${quota.dailyLimit} Smart Captures left today`}
                    </span>
                  </div>
                  {!quota.canCapture && quota.tier === 'free' && (
                    <Link href="/settings/billing?from=ai_notebook_scan" className={styles.quotaUpgradeBtn}>
                      Upgrade to Pro
                    </Link>
                  )}
                </div>
              )}

              {scanError && (
                <div className={styles.errorBanner} role="alert">
                  <div className={styles.errorBannerRow}>
                    <Symbol name="warning" size={16} />
                    <span>{scanError}</span>
                  </div>
                  <div className={styles.errorBannerActions}>
                    <button
                      type="button"
                      className={styles.errorActionBtn}
                      onClick={() => {
                        setScanError('');
                        fileInputRef.current?.click();
                      }}
                    >
                      Retake Photo
                    </button>
                    {onAddManually && (
                      <button
                        type="button"
                        className={styles.errorSecondaryBtn}
                        onClick={onAddManually}
                      >
                        Add Client Manually
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Success State after Import */}
              {importedSummary ? (
                <div className={styles.successCard}>
                  <div className={styles.successIcon}>
                    <Symbol name="check_circle" size={28} />
                  </div>
                  <h3 className={styles.successTitle}>
                    {importedSummary.count}{' '}
                    {importedSummary.count === 1 ? 'Client' : 'Clients'} Migrated Safely
                  </h3>
                  <p className={styles.successSub}>
                    Saved to your directory and linked to <strong>{importedSummary.label}</strong> so
                    you can verify the original handwriting anytime.
                  </p>
                  <div className={styles.successActions}>
                    <button
                      type="button"
                      className={styles.primaryBtn}
                      onClick={() => resetCurrentScan(true)}
                    >
                      <Symbol name="photo_camera" size={16} />
                      <span>Scan Next Page</span>
                    </button>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => {
                        setTab('archive');
                        loadArchive('');
                      }}
                    >
                      <Symbol name="menu_book" size={15} />
                      <span>View Archive</span>
                    </button>
                  </div>
                </div>
              ) : drafts.length === 0 ? (
                /* Capture / Upload Dropzone */
                <div className={styles.captureCard}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileSelected}
                    hidden
                    disabled={scanning}
                  />
                  <div className={styles.captureIcon}>
                    <Symbol name={scanning ? 'sync' : 'add_a_photo'} size={28} />
                  </div>
                  <h3 className={styles.captureTitle}>
                    {scanning
                      ? 'Reading handwriting & mapping measurements...'
                      : 'Snap a Measurement Notebook Page'}
                  </h3>
                  <p className={styles.captureSub}>
                    {scanning
                      ? 'Saving the original page photo and detecting every client on this sheet.'
                      : 'Supports multiple clients per page, Nigerian tailor shorthand (Sh, SL, Ch, TL, Tr, Lap), and fractions. You verify every number before saving.'}
                  </p>
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    onClick={() => fileInputRef.current?.click()}
                    disabled={scanning || Boolean(quota && !quota.canCapture)}
                  >
                    <Symbol name="photo_camera" size={16} />
                    <span>
                      {scanning
                        ? 'Scanning Page...'
                        : quota && !quota.canCapture
                          ? 'Smart Capture Limit Reached'
                          : 'Choose or Snap Photo'}
                    </span>
                  </button>
                  {quota && !quota.canCapture && (
                    <div className={styles.quotaFallbackRow}>
                      {quota.tier === 'free' && (
                        <Link href="/settings/billing?from=ai_notebook_scan" className={styles.primaryBtn}>
                          Upgrade to Pro (20/day)
                        </Link>
                      )}
                      {onAddManually && (
                        <button
                          type="button"
                          className={styles.secondaryBtn}
                          onClick={onAddManually}
                        >
                          Add Client Manually
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                /* Side-by-Side Verification Workspace */
                <div className={styles.verifyWorkspace}>
                  {previewImageUrl && (
                    <div className={styles.sourcePreviewCard}>
                      <div className={styles.sourcePreviewHeader}>
                        <span className={styles.sourcePreviewLabel}>
                          {notebookLabel || 'Measurement Notebook'}
                          {pageNumber ? ` · Page ${pageNumber}` : ''}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <button
                            type="button"
                            className={styles.zoomBtn}
                            onClick={() => setEditingBookMeta((v) => !v)}
                          >
                            <span>{editingBookMeta ? 'Done' : 'Rename'}</span>
                          </button>
                          <button
                            type="button"
                            className={styles.zoomBtn}
                            onClick={() => setZoomedImageUrl(previewImageUrl)}
                          >
                            <Symbol name="visibility" size={13} />
                            <span>Zoom</span>
                          </button>
                        </div>
                      </div>
                      {editingBookMeta && (
                        <div className={styles.metaGrid}>
                          <input
                            type="text"
                            value={notebookLabel}
                            onChange={(e) => setNotebookLabel(e.target.value)}
                            placeholder="Notebook name"
                            aria-label="Notebook name"
                            className={styles.textInput}
                          />
                          <input
                            type="text"
                            value={pageNumber}
                            onChange={(e) => setPageNumber(e.target.value)}
                            placeholder="Page #"
                            aria-label="Page number"
                            className={styles.textInput}
                          />
                        </div>
                      )}
                      <img
                        src={previewImageUrl}
                        alt="Scanned notebook page"
                        className={styles.sourcePreviewImg}
                        onClick={() => setZoomedImageUrl(previewImageUrl)}
                      />
                      {providerBadge && (
                        <span className={styles.providerMeta}>Extracted via {providerBadge}</span>
                      )}
                    </div>
                  )}

                  {drafts.some(
                    (d) =>
                      d.lowConfidenceFields.length > 0 ||
                      Object.keys(d.measurements).length === 0 ||
                      (d.phone.trim().length > 0 && !validatePhoneNumber(d.phone.trim()).isValid)
                  ) && (
                      <div className={styles.partialWarningBanner} role="status">
                        <div className={styles.partialWarningText}>
                          <Symbol name="warning" size={16} />
                          <span>
                            <strong>Partial reading — quick check needed:</strong> Fields in amber had unclear handwriting or incomplete digits. Tap Zoom to compare with your notebook before importing.
                          </span>
                        </div>
                        {previewImageUrl && (
                          <button
                            type="button"
                            className={styles.partialZoomBtn}
                            onClick={() => setZoomedImageUrl(previewImageUrl)}
                          >
                            Zoom Photo
                          </button>
                        )}
                      </div>
                    )}

                  <div className={styles.draftsHeader}>
                    <span className={styles.draftsCount}>
                      {drafts.length} {drafts.length === 1 ? 'client' : 'clients'} detected — verify numbers before saving
                    </span>
                  </div>

                  <div className={styles.draftList}>
                    {drafts.map((draft) => {
                      const availableToAdd = Object.keys(MEASUREMENT_LABELS).filter(
                        (k) => !(k in draft.measurements)
                      );

                      return (
                        <div
                          key={draft.draftId}
                          className={`${styles.draftCard} ${!draft.selected ? styles.draftCardMuted : ''}`}
                        >
                          <div className={styles.draftTopRow}>
                            <label className={styles.checkboxLabel}>
                              <input
                                type="checkbox"
                                checked={draft.selected}
                                onChange={(e) =>
                                  updateDraft(draft.draftId, { selected: e.target.checked })
                                }
                              />
                              <span className={styles.draftCardHeading}>
                                {draft.fullName || 'Unnamed Client'}
                              </span>
                            </label>

                            <div className={styles.genderToggle}>
                              <button
                                type="button"
                                className={`${styles.genderBtn} ${draft.gender === 'male' ? styles.genderBtnActive : ''}`}
                                onClick={() => updateDraft(draft.draftId, { gender: 'male' })}
                              >
                                Male
                              </button>
                              <button
                                type="button"
                                className={`${styles.genderBtn} ${draft.gender === 'female' ? styles.genderBtnActive : ''}`}
                                onClick={() => updateDraft(draft.draftId, { gender: 'female' })}
                              >
                                Female
                              </button>
                            </div>
                          </div>

                          {draft.matchedCustomerId && (
                            <div className={styles.duplicateBanner}>
                              <span>
                                Matches existing client <strong>{draft.matchedCustomerName}</strong>
                              </span>
                              <div className={styles.duplicateChoices}>
                                <button
                                  type="button"
                                  className={`${styles.choiceChip} ${draft.mergeMode === 'update' ? styles.choiceChipActive : ''}`}
                                  onClick={() => updateDraft(draft.draftId, { mergeMode: 'update' })}
                                >
                                  Update Measurements
                                </button>
                                <button
                                  type="button"
                                  className={`${styles.choiceChip} ${draft.mergeMode === 'create' ? styles.choiceChipActive : ''}`}
                                  onClick={() => updateDraft(draft.draftId, { mergeMode: 'create' })}
                                >
                                  Create New
                                </button>
                              </div>
                            </div>
                          )}

                          <div className={styles.clientFieldsGrid}>
                            <label className={styles.fieldGroup}>
                              <span className={styles.fieldLabel}>
                                Full Name
                                {draft.lowConfidenceFields.includes('fullName') && (
                                  <span className={styles.verifyTag}>Verify</span>
                                )}
                              </span>
                              <input
                                type="text"
                                value={draft.fullName}
                                onChange={(e) =>
                                  updateDraft(draft.draftId, { fullName: e.target.value })
                                }
                                className={`${styles.textInput} ${draft.lowConfidenceFields.includes('fullName')
                                    ? styles.amberInput
                                    : ''
                                  }`}
                              />
                            </label>
                            <label className={styles.fieldGroup}>
                              <span className={styles.fieldLabel}>
                                Phone / WhatsApp
                                {draft.lowConfidenceFields.includes('phone') && (
                                  <span className={styles.verifyTag}>Verify</span>
                                )}
                              </span>
                              <input
                                type="tel"
                                value={draft.phone}
                                onChange={(e) =>
                                  updateDraft(draft.draftId, { phone: e.target.value })
                                }
                                placeholder="Optional — add later if missing"
                                className={`${styles.textInput} ${draft.lowConfidenceFields.includes('phone')
                                    ? styles.amberInput
                                    : ''
                                  }`}
                              />
                            </label>
                          </div>

                          {/* Extracted Measurements Grid */}
                          <div className={styles.measureSection}>
                            <div className={styles.measureHeader}>
                              <span className={styles.fieldLabel}>Extracted Measurements (in)</span>
                              {availableToAdd.length > 0 && (
                                <select
                                  aria-label="Add measurement field"
                                  className={styles.addMeasureSelect}
                                  value=""
                                  onChange={(e) => {
                                    if (e.target.value) {
                                      updateDraftMeasurement(draft.draftId, e.target.value, '');
                                    }
                                  }}
                                >
                                  <option value="">+ Add Field</option>
                                  {availableToAdd.map((k) => (
                                    <option key={k} value={k}>
                                      {MEASUREMENT_LABELS[k] || k}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>

                            <div className={styles.measureGrid}>
                              {Object.entries(draft.measurements).map(([k, val]) => {
                                const isUncertain = draft.lowConfidenceFields.includes(k);
                                return (
                                  <div
                                    key={k}
                                    className={`${styles.measureCell} ${isUncertain ? styles.measureCellAmber : ''}`}
                                  >
                                    <div className={styles.measureCellTop}>
                                      <span className={styles.measureName}>
                                        {MEASUREMENT_LABELS[k] || k}
                                      </span>
                                      <button
                                        type="button"
                                        className={styles.measureRemoveBtn}
                                        onClick={() => removeDraftMeasurement(draft.draftId, k)}
                                        aria-label={`Remove ${MEASUREMENT_LABELS[k] || k}`}
                                      >
                                        <Symbol name="close" size={11} />
                                      </button>
                                    </div>
                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      value={val}
                                      aria-label={`${MEASUREMENT_LABELS[k] || k} measurement`}
                                      onChange={(e) =>
                                        updateDraftMeasurement(draft.draftId, k, e.target.value)
                                      }
                                      className={styles.measureInput}
                                    />
                                    {isUncertain && (
                                      <span className={styles.verifyMicro}>Verify digit</span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          <label className={styles.fieldGroup}>
                            <span className={styles.fieldLabel}>Notebook & Fit Notes</span>
                            <input
                              type="text"
                              value={draft.notes}
                              onChange={(e) =>
                                updateDraft(draft.draftId, { notes: e.target.value })
                              }
                              placeholder="Any extra style or posture notes..."
                              className={styles.textInput}
                            />
                          </label>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'archive' && (
            <div className={styles.archiveSection}>
              <div className={styles.archiveSearchWrap}>
                <Symbol name="search" size={16} className={styles.archiveSearchIcon} />
                <input
                  type="search"
                  value={archiveQuery}
                  onChange={(e) => setArchiveQuery(e.target.value)}
                  placeholder="Search client name, notebook, or page #..."
                  aria-label="Search notebook archive"
                  className={styles.archiveSearchInput}
                />
              </div>

              {archiveLoading ? (
                <p className={styles.archiveEmpty}>Searching your notebook pages...</p>
              ) : archiveScans.length === 0 ? (
                <div className={styles.archiveEmptyCard}>
                  <Symbol name="menu_book" size={30} />
                  <p>
                    {archiveQuery.trim()
                      ? `No scanned notebook pages found matching "${archiveQuery}".`
                      : 'No notebook pages scanned yet. Scan your first page to build a searchable archive.'}
                  </p>
                </div>
              ) : (
                <div className={styles.archiveList}>
                  {archiveScans.map((scan) => (
                    <div key={scan.id} className={styles.archiveCard}>
                      {scan.imageUrl && (
                        <button
                          type="button"
                          className={styles.archiveThumbBtn}
                          onClick={() => setZoomedImageUrl(scan.imageUrl)}
                          aria-label={`Inspect notebook page ${scan.pageNumber || ''}`}
                        >
                          <img
                            src={scan.imageUrl}
                            alt={scan.notebookLabel || 'Notebook page'}
                            className={styles.archiveThumb}
                          />
                        </button>
                      )}
                      <div className={styles.archiveMeta}>
                        <div className={styles.archiveTitleRow}>
                          <span className={styles.archiveBookTitle}>
                            {scan.notebookLabel || 'Measurement Notebook'}
                            {scan.pageNumber ? ` · Page ${scan.pageNumber}` : ''}
                          </span>
                          <span
                            className={
                              scan.status === 'imported'
                                ? styles.statusImported
                                : styles.statusExtracted
                            }
                          >
                            {scan.status === 'imported' ? 'Imported' : 'Scanned'}
                          </span>
                        </div>
                        <div className={styles.archiveNames}>
                          {scan.extractedNames.length > 0 ? (
                            scan.extractedNames.map((name) => (
                              <span key={name} className={styles.namePill}>
                                {name}
                              </span>
                            ))
                          ) : (
                            <span className={styles.archiveMuted}>No client names indexed</span>
                          )}
                        </div>
                        <div className={styles.archiveFooterRow}>
                          <span className={styles.archiveDate}>
                            {new Date(scan.createdAt).toLocaleDateString('en-NG', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </span>
                          {scan.imageUrl && (
                            <button
                              type="button"
                              className={styles.inspectPageBtn}
                              onClick={() => setZoomedImageUrl(scan.imageUrl)}
                            >
                              <Symbol name="visibility" size={13} />
                              <span>Open Page</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Full-Screen Zoom Lightbox for Handwritten Verification */}
        {zoomedImageUrl && (
          <div
            className={styles.lightboxOverlay}
            role="dialog"
            aria-modal="true"
            aria-label="Original notebook page"
            onClick={() => setZoomedImageUrl(null)}
          >
            <button
              type="button"
              className={styles.lightboxClose}
              onClick={() => setZoomedImageUrl(null)}
              aria-label="Close page preview"
            >
              <Symbol name="close" size={20} />
            </button>
            <img
              src={zoomedImageUrl}
              alt="Original handwritten notebook page"
              className={styles.lightboxImg}
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        )}
      </BottomSheet>
    </>
  );
}
