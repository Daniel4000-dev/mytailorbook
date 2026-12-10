'use client';

import { useRef, useState, useMemo, useEffect } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import type { Order, OrderPhoto, OrderStatus } from '@/lib/types';
import Symbol from '@/components/ui/Symbol/Symbol';
import WhatsappIcon from '@/components/ui/WhatsappIcon/WhatsappIcon';
import { useData } from '@/contexts/DataContext';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { compressImage } from '@/lib/compressImage';
import { createClient } from '@/lib/supabase/client';
import { getWhatsAppLink, getTelLink, formatPhone } from '@/lib/formatters';
import { MEASUREMENT_LABELS } from '@/lib/constants';
import { ROUTES } from '@/lib/routes';
import { extractYardage, isOrderOverdue } from '../utils';
import styles from './CuttingBenchInspector.module.css';

const STATUS_LABELS: Record<string, string> = {
  Documented: 'Waiting to Cut',
  Cutting: 'On the Shears',
  Sewing: 'In Sewing',
  Ready: 'Ready',
  Delivered: 'Delivered',
};

function formatDate(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

interface CuttingBenchInspectorProps {
  order: Order | null;
  currentIndex: number;
  totalCount: number;
  onPrev: () => void;
  onNext: () => void;
  onOpenCuttingSlip: (order: Order) => void;
}

export default function CuttingBenchInspector({
  order,
  currentIndex,
  totalCount,
  onPrev,
  onNext,
  onOpenCuttingSlip,
}: CuttingBenchInspectorProps) {
  const router = useRouter();
  const { customers, currentShop, staffMembers, updateOrder, updateOrderStatus } = useData();
  const { user } = useAuth();
  const { showToast } = useToast();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [isEditingTailor, setIsEditingTailor] = useState(false);
  const [customTailorName, setCustomTailorName] = useState('');

  // Reset photo preview & inline edit states whenever active order changes
  useEffect(() => {
    setActivePhotoIndex(0);
    setIsEditingTailor(false);
    setCustomTailorName('');
  }, [order?.id]);

  const customer = useMemo(() => {
    if (!order) return null;
    return (
      customers.find(
        (c) =>
          c &&
          (c.id === order.customerId ||
            (c.fullName &&
              order.customerName &&
              c.fullName.toLowerCase() === order.customerName.toLowerCase()))
      ) || null
    );
  }, [customers, order]);

  const orderMeasurementEntries = useMemo(() => {
    if (!order?.measurements || typeof order.measurements !== 'object') return [];
    return Object.entries(order.measurements).filter(
      ([key, value]) => key !== 'notes' && value !== undefined && value !== null && value !== ''
    );
  }, [order?.measurements]);

  const usingOrderMeasurements = orderMeasurementEntries.length > 0;
  const measurementEntries = useMemo(() => {
    if (usingOrderMeasurements) return orderMeasurementEntries;
    if (!customer?.measurements || typeof customer.measurements !== 'object') return [];
    return Object.entries(customer.measurements).filter(
      ([key, value]) => key !== 'notes' && value !== undefined && value !== null && value !== ''
    );
  }, [usingOrderMeasurements, orderMeasurementEntries, customer?.measurements]);

  const clientPhone = customer?.whatsappNumber;
  const clientName = customer?.fullName || order?.customerName || 'Walk-in Client';
  const shopName = currentShop?.name || 'our shop';

  const whatsappLink = useMemo(() => {
    if (!clientPhone || !order) return null;
    const garmentStyle = order.styleName || 'bespoke order';
    const text = `Good day ${clientName}, this is ${shopName}. We are preparing to cut the fabric for your ${garmentStyle} order (#${(order.id || '').slice(0, 4).toUpperCase()}) and wanted to quickly confirm the details with you.`;
    return getWhatsAppLink(clientPhone, text);
  }, [clientPhone, clientName, order, shopName]);

  if (!order) {
    return (
      <aside className={styles.inspector} aria-label="Cutting Bench Inspector">
        <div className={styles.emptyBench}>
          <div className={styles.emptyBenchIcon}>
            <Symbol name="content_cut" size={28} />
          </div>
          <h3 className={styles.emptyBenchTitle}>Cutting Bench Ready</h3>
          <p className={styles.emptyBenchDesc}>
            Select a fabric bundle from the queue to inspect swatches, verify measurements, assign a cutter, or print a cutting slip.
          </p>
        </div>
      </aside>
    );
  }

  const images = Array.isArray(order.images) ? order.images.filter((img) => Boolean(img?.url)) : [];
  const safePhotoIdx = activePhotoIndex < images.length ? activePhotoIndex : 0;
  const activePhoto = images[safePhotoIdx] ?? null;

  const orderTag = `#${(order.id || '').slice(0, 4).toUpperCase()}`;
  const overdue = isOrderOverdue(order);
  const isRush = order.priority === 'rush';
  const isUrgent = order.priority === 'urgent';
  const hasPriority = isRush || isUrgent;
  const isClientFabric = order.materialSuppliedBy === 'customer';
  const isShopFabric = order.materialSuppliedBy === 'shop';
  const yardage = extractYardage(order.orderDetails);

  const handleTransition = async (targetStatus: OrderStatus, successMessage: string) => {
    setIsAdvancing(true);
    try {
      const res = await updateOrderStatus(
        order.id,
        targetStatus,
        user?.uid || 'tailor',
        user?.name || 'Master Cutter'
      );
      if (res?.queuedOffline) {
        showToast(
          'Saved on this device only (offline). Stage progress will update once synced.',
          'info'
        );
      } else {
        showToast(successMessage, 'success');
      }
      if (targetStatus === 'Cutting') {
        onOpenCuttingSlip(order);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update order stage', 'error');
    } finally {
      setIsAdvancing(false);
    }
  };

  const handleAssign = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      await updateOrder(order.id, { assignedToName: trimmed });
      showToast(`Tailor assigned to ${trimmed}`, 'success');
      setIsEditingTailor(false);
      setCustomTailorName('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to assign tailor', 'error');
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const file = files[0];
    setIsUploading(true);
    try {
      const compressed = await compressImage(file);
      let url: string;
      try {
        const supabase = createClient();
        const ext = compressed.name.split('.').pop() || 'jpg';
        const path = `${order.shopId}/${order.id}/${crypto.randomUUID()}.${ext}`;
        const { error } = await supabase.storage.from('order-photos').upload(path, compressed, {
          cacheControl: '3600',
          upsert: false,
        });
        if (error) throw error;
        url = supabase.storage.from('order-photos').getPublicUrl(path).data.publicUrl;
      } catch {
        url = URL.createObjectURL(file);
      }
      const newPhoto: OrderPhoto = {
        url,
        stage: order.status,
        uploadedAt: new Date().toISOString(),
      };
      const updatedImages = [...(order.images || []), newPhoto];
      await updateOrder(order.id, { images: updatedImages });
      setActivePhotoIndex(updatedImages.length - 1);
      showToast('Fabric photo attached to order', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to attach photo', 'error');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  return (
    <aside className={styles.inspector} aria-label="Cutting Bench Inspector">
      <input
        type="file"
        accept="image/*"
        ref={fileInputRef}
        onChange={handlePhotoUpload}
        style={{ display: 'none' }}
      />

      {/* 1. Top Stepper & Status Header */}
      <div className={styles.headerBar}>
        <div className={styles.headerLeft}>
          <span className={styles.refPill}>{orderTag}</span>
          <span className={`${styles.statusPill} ${styles[`status_${order.status}`] || ''}`}>
            {STATUS_LABELS[order.status] || order.status}
          </span>
        </div>

        <div className={styles.stepper} aria-label="Queue navigation">
          <span className={styles.stepperCount}>
            {totalCount > 0 ? `${currentIndex + 1} of ${totalCount}` : '0 of 0'}
          </span>
          <button
            type="button"
            className={styles.stepperBtn}
            onClick={onPrev}
            disabled={currentIndex <= 0}
            aria-label="Previous fabric bundle"
            title="Previous bundle"
          >
            <Symbol name="chevron_left" size={16} />
          </button>
          <button
            type="button"
            className={styles.stepperBtn}
            onClick={onNext}
            disabled={currentIndex < 0 || currentIndex >= totalCount - 1}
            aria-label="Next fabric bundle"
            title="Next bundle"
          >
            <Symbol name="chevron_right" size={16} />
          </button>
        </div>
      </div>

      {/* 2. Scrollable Inspector Body */}
      <div className={styles.scrollBody}>
        {/* Hero Swatch Photo */}
        <div className={styles.heroWrap}>
          {activePhoto ? (
            <>
              <Image
                src={activePhoto.url}
                alt={`Fabric swatch for ${clientName}`}
                fill
                sizes="420px"
                className={styles.heroImg}
                unoptimized
              />
              {activePhoto.stage && (
                <span className={styles.photoStageTag}>{activePhoto.stage}</span>
              )}
              <button
                type="button"
                className={styles.uploadOverlayBtn}
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
              >
                <Symbol name="photo_camera" size={13} />
                <span>{isUploading ? 'Uploading…' : 'Add Photo'}</span>
              </button>
            </>
          ) : (
            <div className={styles.heroEmpty}>
              <Symbol name="texture" size={32} className={styles.heroEmptyIcon} />
              <span className={styles.heroEmptyText}>No swatch photo attached</span>
              <button
                type="button"
                className={styles.snapBtn}
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
              >
                <Symbol name="photo_camera" size={14} />
                <span>{isUploading ? 'Uploading…' : 'Upload Swatch Photo'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Multi-Photo Thumbnail Strip (Fabric + Style Reference) */}
        {images.length > 1 && (
          <div className={styles.thumbStrip} role="list" aria-label="Order reference photos">
            {images.map((img, idx) => (
              <button
                key={`${img.url}-${idx}`}
                type="button"
                className={`${styles.thumbBtn} ${idx === safePhotoIdx ? styles.thumbBtnActive : ''}`}
                onClick={() => setActivePhotoIndex(idx)}
                aria-label={`View photo ${idx + 1}${img.stage ? ` (${img.stage})` : ''}`}
              >
                <Image
                  src={img.url}
                  alt={`Reference ${idx + 1}`}
                  fill
                  sizes="64px"
                  className={styles.thumbImg}
                  unoptimized
                />
              </button>
            ))}
          </div>
        )}

        {/* Client & Style Summary */}
        <div className={styles.summaryBlock}>
          <div className={styles.titleRow}>
            <h2 className={styles.clientName}>{clientName}</h2>
            <div className={styles.contactBtns}>
              {whatsappLink && (
                <a
                  href={whatsappLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.whatsappIconBtn}
                  title="Clarify on WhatsApp"
                  aria-label={`WhatsApp ${clientName}`}
                >
                  <WhatsappIcon size={14} />
                </a>
              )}
              {clientPhone && (
                <a
                  href={getTelLink(clientPhone)}
                  className={styles.callIconBtn}
                  title={`Call ${formatPhone(clientPhone)}`}
                  aria-label={`Call ${clientName}`}
                >
                  <Symbol name="call" size={14} />
                </a>
              )}
            </div>
          </div>

          <div className={styles.metaPills}>
            {order.styleName && <span className={styles.metaStyle}>{order.styleName}</span>}
            {yardage && <span className={styles.metaTag}>{yardage}</span>}
            {isClientFabric && <span className={styles.metaTag}>Client Cloth</span>}
            {isShopFabric && <span className={styles.metaTag}>Shop Material</span>}
            {hasPriority && (
              <span className={`${styles.priorityTag} ${isRush ? styles.priorityRush : styles.priorityUrgent}`}>
                {isRush ? 'Rush' : 'Urgent'}
              </span>
            )}
          </div>

          {order.dueDate && (
            <div className={`${styles.dueRow} ${overdue ? styles.dueOverdue : ''}`}>
              <Symbol name={overdue ? 'warning' : 'event'} size={14} />
              <span>
                Due {formatDate(order.dueDate)}
                {overdue ? ' · Overdue' : ''}
              </span>
            </div>
          )}
        </div>

        {/* Cutting & Design Instructions */}
        {order.orderDetails && (
          <div className={styles.notesCard}>
            <div className={styles.sectionLabel}>
              <Symbol name="notes" size={14} />
              <span>Cutting &amp; Design Notes</span>
            </div>
            <p className={styles.notesText}>{order.orderDetails}</p>
          </div>
        )}

        {/* Cutting Measurements Grid */}
        <div className={styles.specSection}>
          <div className={styles.specHeader}>
            <div className={styles.sectionLabel}>
              <Symbol name="straighten" size={14} />
              <span>Cutting Measurements</span>
            </div>
            {usingOrderMeasurements ? (
              <span className={styles.sourceBadgeCustom}>Custom to garment</span>
            ) : measurementEntries.length > 0 ? (
              <span className={styles.sourceBadgeProfile}>Client profile</span>
            ) : null}
          </div>

          {measurementEntries.length > 0 ? (
            <div className={styles.measurementsGrid}>
              {measurementEntries.map(([key, val]) => (
                <div key={key} className={styles.measurementCell}>
                  <span className={styles.measurementKey}>{MEASUREMENT_LABELS[key] || key}</span>
                  <span className={styles.measurementVal}>{String(val)}&quot;</span>
                </div>
              ))}
            </div>
          ) : (
            <p className={styles.emptyNotice}>No body measurements recorded yet.</p>
          )}
        </div>

        {/* Inline Cutter / Tailor Assignment */}
        <div className={styles.assignSection}>
          <div className={styles.specHeader}>
            <div className={styles.sectionLabel}>
              <Symbol name="engineering" size={14} />
              <span>Assigned Tailor / Cutter</span>
            </div>
            <button
              type="button"
              className={styles.inlineEditBtn}
              onClick={() => setIsEditingTailor((prev) => !prev)}
            >
              {isEditingTailor ? 'Cancel' : 'Change'}
            </button>
          </div>

          {!isEditingTailor ? (
            <div className={styles.assignedValue}>
              {order.assignedToName || 'Unassigned (Waiting on table)'}
            </div>
          ) : (
            <div className={styles.assignEditor}>
              {staffMembers && staffMembers.length > 0 && (
                <div className={styles.staffChipRow}>
                  {staffMembers.map((staff) => (
                    <button
                      key={staff.uid}
                      type="button"
                      className={`${styles.staffChip} ${order.assignedToName === staff.name ? styles.staffChipActive : ''}`}
                      onClick={() => handleAssign(staff.name)}
                    >
                      {staff.name}
                    </button>
                  ))}
                </div>
              )}
              <div className={styles.customAssignRow}>
                <input
                  type="text"
                  className={styles.customAssignInput}
                  placeholder="Enter cutter or tailor name…"
                  value={customTailorName}
                  onChange={(e) => setCustomTailorName(e.target.value)}
                />
                <button
                  type="button"
                  className={styles.customAssignBtn}
                  onClick={() => handleAssign(customTailorName)}
                  disabled={!customTailorName.trim()}
                >
                  Assign
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. Sticky Action Footer */}
      <div className={styles.footerActions}>
        {order.status === 'Documented' && (
          <button
            type="button"
            className={styles.primaryActionBtn}
            onClick={() => handleTransition('Cutting', 'Moved to Cutting (On the Shears)')}
            disabled={isAdvancing}
          >
            <Symbol name="content_cut" size={16} />
            <span>{isAdvancing ? 'Updating Stage…' : 'Start Cutting Cloth'}</span>
          </button>
        )}

        {order.status === 'Cutting' && (
          <div className={styles.cuttingActions}>
            {staffMembers && staffMembers.length > 0 && (
              <div className={styles.handoffBlock}>
                <span className={styles.handoffLabel}>Quick handoff to sewing:</span>
                <div className={styles.handoffChips}>
                  {staffMembers.slice(0, 4).map((staff) => (
                    <button
                      key={staff.uid}
                      type="button"
                      className={styles.handoffChip}
                      disabled={isAdvancing}
                      onClick={async () => {
                        await handleAssign(staff.name);
                        await handleTransition('Sewing', `Cloth cut and handed to ${staff.name}`);
                      }}
                    >
                      {staff.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button
              type="button"
              className={styles.primarySewingBtn}
              onClick={() => handleTransition('Sewing', 'Cloth cut and passed to sewing')}
              disabled={isAdvancing}
            >
              <Symbol name="precision_manufacturing" size={16} />
              <span>{isAdvancing ? 'Updating Stage…' : 'Pass to Sewing Machine'}</span>
            </button>
            <button
              type="button"
              className={styles.subtleRevertBtn}
              onClick={() => handleTransition('Documented', 'Returned to Waiting to Cut')}
              disabled={isAdvancing}
            >
              Return to Waiting to Cut
            </button>
          </div>
        )}

        {order.status === 'Sewing' && (
          <button
            type="button"
            className={styles.subtleRevertBtn}
            onClick={() => handleTransition('Cutting', 'Returned to Cutting Table')}
            disabled={isAdvancing}
          >
            Return to Cutting Table
          </button>
        )}

        <div className={styles.secondaryRow}>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={() => onOpenCuttingSlip(order)}
          >
            <Symbol name="straighten" size={15} />
            <span>Cutting Slip</span>
          </button>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={() => router.push(`${ROUTES.productionOrder(order)}?from=fabrics`)}
          >
            <Symbol name="open_in_new" size={15} />
            <span>Full Order</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
