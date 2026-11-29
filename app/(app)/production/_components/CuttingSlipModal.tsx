'use client';

import { useState } from 'react';
import Image from 'next/image';
import BottomSheet from '@/components/ui/BottomSheet/BottomSheet';
import Symbol from '@/components/ui/Symbol/Symbol';
import WhatsappIcon from '@/components/ui/WhatsappIcon/WhatsappIcon';
import { MEASUREMENT_LABELS } from '@/lib/constants';
import { getWhatsAppLink, getTelLink, formatPhone } from '@/lib/formatters';
import { APP_CONFIG } from '@/lib/config';
import { useToast } from '@/contexts/ToastContext';
import type { Order, Customer, BundleChecklist } from '@/lib/types';
import { parseEmbellishmentData } from '../[orderId]/_components/OrderEmbellishmentTracker';
import styles from './CuttingSlipModal.module.css';

interface CuttingSlipModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: Order | null;
  customer: Customer | null;
  onUpdateBundleChecklist?: (updatedBundle: BundleChecklist) => void;
}

export default function CuttingSlipModal({
  isOpen,
  onClose,
  order,
  customer,
  onUpdateBundleChecklist,
}: CuttingSlipModalProps) {
  const { showToast } = useToast();
  const [isCopied, setIsCopied] = useState(false);

  if (!order) return null;

  const orderMeasurementEntries = (
    order.measurements && typeof order.measurements === 'object'
      ? Object.entries(order.measurements)
      : []
  ).filter(
    ([key, value]) => key !== 'notes' && value !== undefined && value !== null && value !== ''
  );
  const usingOrderMeasurements = orderMeasurementEntries.length > 0;
  const customerMeasurementEntries = (
    customer?.measurements && typeof customer.measurements === 'object'
      ? Object.entries(customer.measurements)
      : []
  ).filter(
    ([key, value]) => key !== 'notes' && value !== undefined && value !== null && value !== ''
  );
  const measurementEntries = usingOrderMeasurements
    ? orderMeasurementEntries
    : customerMeasurementEntries;

  const fabricMatch = order.orderDetails?.match(/\[Fabric:\s*([^\]]+)\]/i);
  const fabricNote = fabricMatch ? fabricMatch[1] : null;
  const cleanOrderDetails = (order.orderDetails || '').replace(/\[Fabric:\s*[^\]]+\]/i, '').trim();

  // Yardage extraction
  const yardageMatch = order.orderDetails?.match(/(\d+(?:\.\d+)?)\s*(?:yds?|yards?)/i);
  const yardage = yardageMatch ? `${yardageMatch[1]} yds` : null;

  // Specialty Craft info
  const craftTask = order.craftTask && order.craftTask.required ? order.craftTask : null;
  const legacyCraft = !craftTask && order.orderDetails ? parseEmbellishmentData(order.orderDetails) : null;
  const hasCraft = Boolean(craftTask || legacyCraft);
  const craftTiming = craftTask ? craftTask.timing : (legacyCraft?.timing === 'After Sewing' ? 'after_assembly' : 'before_assembly');
  const craftType = craftTask?.type
    ? craftTask.type.charAt(0).toUpperCase() + craftTask.type.slice(1)
    : legacyCraft?.type || 'Specialty Craft';
  const craftPerformer = craftTask?.assignedStaffName || craftTask?.vendorName || legacyCraft?.artisan || 'Artisan';
  const craftNotes = craftTask?.notes || legacyCraft?.notes || null;

  // Bundle Checklist
  const bundle = order.bundleChecklist || {};
  const bundleCompletedCount = [bundle.fabricCut, bundle.liningCut, bundle.interfacingFused, bundle.trimmingsPrepared].filter(Boolean).length;

  const handleToggleBundle = (key: keyof BundleChecklist) => {
    const updated: BundleChecklist = {
      ...bundle,
      [key]: !bundle[key],
    };
    if (onUpdateBundleChecklist) {
      onUpdateBundleChecklist(updated);
    }
  };

  const photo = order.images?.[0]?.url || null;
  const isClientFabric = order.materialSuppliedBy === 'customer';
  const isShopFabric = order.materialSuppliedBy === 'shop';
  const isRush = order.priority === 'rush';
  const isUrgent = order.priority === 'urgent';
  const hasPriority = isRush || isUrgent;

  const customerName = customer?.fullName || order.customerName || 'Walk-in Client';
  const customerPhone = customer?.whatsappNumber;
  const postureNotes = customer?.measurementNotes || (typeof order.measurements?.notes === 'string' ? order.measurements.notes : null);

  const handlePrint = () => {
    window.print();
  };

  const generateSlipText = () => {
    const lines = [
      `===============================`,
      `WORKSHOP CUTTING SLIP`,
      `===============================`,
      `Ref: #${(order.id || '').slice(0, 4).toUpperCase()} | ${order.styleName || 'Custom Garment'}`,
      `Client: ${customerName}`,
      customerPhone ? `Contact: ${formatPhone(customerPhone)}` : null,
      fabricNote ? `Fabric: ${fabricNote}` : null,
      yardage ? `Yardage: ${yardage}` : null,
      isClientFabric ? `Material Source: Client Provided` : isShopFabric ? `Material Source: Shop Stock` : null,
      order.dueDate ? `Due Date: ${(() => {
        try {
          const d = new Date(order.dueDate);
          return isNaN(d.getTime()) ? order.dueDate : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
        } catch {
          return order.dueDate;
        }
      })()}` : null,
      hasPriority ? `Priority: ${isRush ? 'RUSH DELIVERY' : 'URGENT WORKSHOP'}` : null,
      order.assignedToName ? `Assigned Tailor: ${order.assignedToName}` : null,
      hasCraft ? `\n--- SPECIALTY CRAFT & EMBROIDERY ---\n• Type: ${craftType}\n• Timing: ${craftTiming === 'before_assembly' ? 'BEFORE SEWING (Flat Panels) - DO NOT JOIN SEAMS UNTIL RETURNED' : 'AFTER SEWING (Assembled Garment)'}\n• Assigned: ${craftPerformer}${craftTask?.threadOrColorCode ? `\n• Thread Code: ${craftTask.threadOrColorCode}` : ''}${craftNotes ? `\n• Motif Notes: ${craftNotes}` : ''}` : null,
      postureNotes ? `\n--- CLIENT POSTURE & FIT NOTES ---\n• ${postureNotes}` : null,
      ``,
      `--- CUTTING MEASUREMENTS ---`,
      ...measurementEntries.map(([key, val]) => `• ${MEASUREMENT_LABELS[key] || key}: ${val}"`),
      ``,
      `--- CUTTING BUNDLE CHECKLIST ---`,
      `[${bundle.fabricCut ? 'X' : ' '}] Cloth Cut`,
      `[${bundle.liningCut ? 'X' : ' '}] Lining Cut`,
      `[${bundle.interfacingFused ? 'X' : ' '}] Interfacing / Canvas Fused`,
      `[${bundle.trimmingsPrepared ? 'X' : ' '}] Trimmings & Zippers Prepared`,
      cleanOrderDetails ? `\n--- TAILOR NOTES & CUTTING SPEC ---\n${cleanOrderDetails}` : null,
      `===============================`,
      `${APP_CONFIG.name} Workshop OS`,
    ];
    return lines.filter(Boolean).join('\n');
  };

  const handleShareToCutter = async () => {
    const slipText = generateSlipText();

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `Cutting Slip #${order.id.slice(0, 4).toUpperCase()}`,
          text: slipText,
        });
        showToast('Cutting slip dispatched!', 'success');
        return;
      } catch {
        // Fallback to clipboard & WhatsApp on cancellation or unsupported desktop
      }
    }

    try {
      await navigator.clipboard.writeText(slipText);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2500);
      showToast('Cutting slip copied! Opening WhatsApp…', 'success');
    } catch {
      // Ignore clipboard error
    }

    const waUrl = `https://wa.me/?text=${encodeURIComponent(slipText)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleCopySlip = async () => {
    const slipText = generateSlipText();
    try {
      await navigator.clipboard.writeText(slipText);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2500);
      showToast('Cutting slip copied to clipboard!', 'success');
    } catch {
      showToast('Could not copy to clipboard', 'error');
    }
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} variant="modal" noPadding>
      <div className={styles.container}>
        {/* Header */}
        <div className={styles.header}>
          <div className={styles.headerLeft}>
            <div className={styles.slipEyebrowRow}>
              <span className={styles.slipEyebrow}>Workshop Cutting Slip</span>
              {hasPriority && (
                <span className={`${styles.priorityPill} ${isRush ? styles.rushPill : styles.urgentPill}`}>
                  <Symbol name={isRush ? 'local_fire_department' : 'bolt'} size={11} />
                  <span>{isRush ? 'Rush Order' : 'Urgent'}</span>
                </span>
              )}
            </div>
            <h3 className={styles.title}>{order.styleName || cleanOrderDetails || 'Custom Garment'}</h3>
            <span className={styles.refTag}>Ref: #{order.id.slice(0, 4).toUpperCase()}</span>
          </div>

          <div className={styles.headerRight}>
            <button
              type="button"
              className={styles.dispatchBtn}
              onClick={handleShareToCutter}
              title="Send cutting slip to cutter or apprentice on WhatsApp"
            >
              <WhatsappIcon size={14} />
              <span>Share Slip</span>
            </button>
            <button
              type="button"
              className={styles.copyBtn}
              onClick={handleCopySlip}
              title="Copy cutting slip text"
            >
              <Symbol name={isCopied ? 'check' : 'content_copy'} size={14} />
              <span>{isCopied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              className={styles.printBtn}
              onClick={handlePrint}
              aria-label="Print cutting slip"
            >
              <Symbol name="print" size={14} />
              <span>Print</span>
            </button>
          </div>
        </div>

        {/* Customer Card */}
        <div className={styles.customerCard}>
          <div className={styles.customerInfo}>
            <span className={styles.customerName}>{customerName}</span>
            {customerPhone && (
              <span className={styles.customerPhone}>+{customerPhone}</span>
            )}
            {order.assignedToName && (
              <div className={styles.assignedCutterTag}>
                <Symbol name="engineering" size={12} />
                <span>Cutter: {order.assignedToName}</span>
              </div>
            )}
          </div>
          {customerPhone && (
            <div className={styles.customerActions}>
              <a
                href={getTelLink(customerPhone)}
                className={styles.actionIconBtn}
                aria-label={`Call ${customerName}`}
              >
                <Symbol name="call" size={16} />
              </a>
              <a
                href={getWhatsAppLink(customerPhone)}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.actionIconBtn}
                aria-label={`WhatsApp ${customerName}`}
              >
                <WhatsappIcon size={16} />
              </a>
            </div>
          )}
        </div>

        {/* Posture & Client Anatomy Considerations */}
        {postureNotes && (
          <div className={styles.postureCard}>
            <div className={styles.postureLabel}>
              <Symbol name="person" size={14} />
              <span>Posture &amp; Fit Notes</span>
            </div>
            <p className={styles.postureText}>{postureNotes}</p>
          </div>
        )}

        {/* Fabric Swatch & Specifications */}
        {(photo || fabricNote || yardage) && (
          <div className={styles.fabricCard}>
            <div className={styles.fabricHeaderRow}>
              <span className={styles.fabricLabel}>Fabric Specification</span>
              <div className={styles.fabricBadgesRow}>
                {yardage && (
                  <span className={styles.yardageBadge}>
                    <Symbol name="straighten" size={11} />
                    <span>{yardage}</span>
                  </span>
                )}
                {isClientFabric && (
                  <span className={styles.provenancePill}>
                    <Symbol name="person" size={11} />
                    <span>Client Provided</span>
                  </span>
                )}
                {isShopFabric && (
                  <span className={styles.provenancePill}>
                    <Symbol name="storefront" size={11} />
                    <span>Workshop Stock</span>
                  </span>
                )}
              </div>
            </div>

            <div className={styles.fabricBodyRow}>
              {photo && (
                <div className={styles.fabricThumbWrap}>
                  <Image
                    src={photo}
                    alt={fabricNote || 'Cloth Swatch'}
                    fill
                    sizes="72px"
                    className={styles.fabricThumb}
                    unoptimized
                  />
                </div>
              )}
              <div className={styles.fabricDetailsCol}>
                <p className={styles.fabricContent}>
                  {fabricNote || (order.styleName ? `Fabric for ${order.styleName}` : 'Custom workshop fabric')}
                </p>
                {order.dueDate && (
                  <span className={styles.dueDateNotice}>
                    <Symbol name="schedule" size={12} />
                    <span>Due in workshop: {new Date(order.dueDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Specialty Craft & Embroidery Alert Banner */}
        {hasCraft && (
          <div className={styles.craftBanner}>
            <div className={styles.craftBannerHeader}>
              <div className={styles.craftBannerTitleRow}>
                <Symbol name="palette" size={15} />
                <span>Specialty Craft Work Required</span>
              </div>
              <span
                className={`${styles.craftTimingPill} ${
                  craftTiming === 'after_assembly' ? styles.craftTimingPillAfter : ''
                }`}
              >
                <Symbol name="schedule" size={11} />
                <span>
                  {craftTiming === 'before_assembly'
                    ? 'Before Sewing (Flat Panels)'
                    : 'After Sewing (Assembled Garment)'}
                </span>
              </span>
            </div>
            <p className={styles.craftBannerDetails}>
              <strong>{craftType}</strong> • Assigned: <strong>{craftPerformer}</strong>
              {craftTask?.threadOrColorCode ? ` • Thread: ${craftTask.threadOrColorCode}` : ''}
              {craftNotes ? ` • Notes: ${craftNotes}` : ''}
            </p>
          </div>
        )}

        {/* Measurements Grid */}
        <div className={styles.measureSection}>
          <div className={styles.measureSectionHeader}>
            <h4 className={styles.sectionTitle}>Cutting Measurements</h4>
            <span className={styles.measureSourceHint}>
              {usingOrderMeasurements ? 'Garment specific' : 'Customer profile'}
            </span>
          </div>

          {measurementEntries.length === 0 ? (
            <div className={styles.emptyMeasures}>
              <span>No measurements recorded for this garment or customer yet.</span>
            </div>
          ) : (
            <div className={styles.measureGrid}>
              {measurementEntries.map(([key, value]) => (
                <div key={key} className={styles.measureTile}>
                  <span className={styles.measureLabel}>
                    {MEASUREMENT_LABELS[key] || key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}
                  </span>
                  <span className={styles.measureValue}>{value}&quot;</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Cutting Bundle Checklist */}
        <div className={styles.bundleSection}>
          <div className={styles.bundleHeaderRow}>
            <span className={styles.bundleTitle}>Cutting Bundle Checklist</span>
            <span className={styles.bundleProgress}>{bundleCompletedCount} of 4 Ready</span>
          </div>
          <div className={styles.bundleGrid}>
            <button
              type="button"
              className={`${styles.bundleCheckItem} ${bundle.fabricCut ? styles.bundleCheckItemChecked : ''}`}
              onClick={() => handleToggleBundle('fabricCut')}
            >
              <span className={styles.bundleCheckbox}>
                {bundle.fabricCut ? <Symbol name="check" size={13} /> : null}
              </span>
              <span>1. Cloth Cut</span>
            </button>

            <button
              type="button"
              className={`${styles.bundleCheckItem} ${bundle.liningCut ? styles.bundleCheckItemChecked : ''}`}
              onClick={() => handleToggleBundle('liningCut')}
            >
              <span className={styles.bundleCheckbox}>
                {bundle.liningCut ? <Symbol name="check" size={13} /> : null}
              </span>
              <span>2. Lining Cut</span>
            </button>

            <button
              type="button"
              className={`${styles.bundleCheckItem} ${bundle.interfacingFused ? styles.bundleCheckItemChecked : ''}`}
              onClick={() => handleToggleBundle('interfacingFused')}
            >
              <span className={styles.bundleCheckbox}>
                {bundle.interfacingFused ? <Symbol name="check" size={13} /> : null}
              </span>
              <span>3. Interfacing Fused</span>
            </button>

            <button
              type="button"
              className={`${styles.bundleCheckItem} ${bundle.trimmingsPrepared ? styles.bundleCheckItemChecked : ''}`}
              onClick={() => handleToggleBundle('trimmingsPrepared')}
            >
              <span className={styles.bundleCheckbox}>
                {bundle.trimmingsPrepared ? <Symbol name="check" size={13} /> : null}
              </span>
              <span>4. Trimmings Ready</span>
            </button>
          </div>
        </div>

        {/* Tailor Notes & Instructions */}
        {cleanOrderDetails && (
          <div className={styles.notesCard}>
            <span className={styles.notesLabel}>Tailor Notes &amp; Styling Details</span>
            <p className={styles.notesText}>{cleanOrderDetails}</p>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
