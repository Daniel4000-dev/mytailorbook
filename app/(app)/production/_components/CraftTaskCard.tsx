'use client';

import { useState, useMemo } from 'react';
import Symbol from '@/components/ui/Symbol/Symbol';
import WhatsappIcon from '@/components/ui/WhatsappIcon/WhatsappIcon';
import Button from '@/components/ui/Button/Button';
import Input from '@/components/ui/Input/Input';
import MoneyInput from '@/components/ui/MoneyInput/MoneyInput';
import { formatCurrency, getWhatsAppLink } from '@/lib/formatters';
import type { Order, CraftTask, CraftTaskType, CraftTaskTiming, CraftTaskStatus, User } from '@/lib/types';
import { parseEmbellishmentData, updateOrderDetailsWithEmbellishment } from '../[orderId]/_components/OrderEmbellishmentTracker';
import styles from './CraftTaskCard.module.css';

interface CraftTaskCardProps {
  order: Order;
  staffMembers?: User[];
  onUpdate?: (craftTask: CraftTask | null, updatedDetails?: string) => Promise<void> | void;
  currency?: string;
}

const CRAFT_TYPE_OPTIONS: { label: string; value: CraftTaskType }[] = [
  { label: 'Computer Embroidery', value: 'embroidery' },
  { label: 'Hand Beading', value: 'beading' },
  { label: 'Rhinestone Stoning', value: 'stoning' },
  { label: 'Monogram & Crest', value: 'monogram' },
  { label: 'Pleating', value: 'pleating' },
  { label: 'Other Craft', value: 'other' },
];

const TIMING_OPTIONS: { label: string; value: CraftTaskTiming; hint: string }[] = [
  {
    label: 'Before Sewing (Flat Panels)',
    value: 'before_assembly',
    hint: 'Fabric must be cut, sent to artisan, and returned before assembling seams.',
  },
  {
    label: 'After Sewing (Assembled Garment)',
    value: 'after_assembly',
    hint: 'Garment is sewn or fitted first; beading/stoning applied to finished piece.',
  },
];

export default function CraftTaskCard({
  order,
  staffMembers = [],
  onUpdate,
  currency,
}: CraftTaskCardProps) {
  // 1. Resolve active craft data: prioritize first-class order.craftTask, fallback to orderDetails legacy tag
  const resolvedTask = useMemo<CraftTask | null>(() => {
    if (order.craftTask && order.craftTask.required) {
      return order.craftTask;
    }
    const legacy = parseEmbellishmentData(order.orderDetails || '');
    if (legacy) {
      const typeLower = (legacy.type || '').toLowerCase();
      let type: CraftTaskType = 'other';
      if (typeLower.includes('embroid')) type = 'embroidery';
      else if (typeLower.includes('bead')) type = 'beading';
      else if (typeLower.includes('stone') || typeLower.includes('stoning')) type = 'stoning';
      else if (typeLower.includes('mono')) type = 'monogram';
      else if (typeLower.includes('pleat')) type = 'pleating';

      return {
        required: true,
        type,
        timing: legacy.timing === 'After Sewing' ? 'after_assembly' : 'before_assembly',
        vendorName: legacy.artisan || undefined,
        vendorPhone: legacy.phone || undefined,
        expectedReturnDate: legacy.due || undefined,
        notes: legacy.notes || undefined,
        status: legacy.status === 'Returned & Inspected' ? 'completed' : 'in_progress',
      };
    }
    return null;
  }, [order.craftTask, order.orderDetails]);

  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form states
  const [formType, setFormType] = useState<CraftTaskType>('embroidery');
  const [formTiming, setFormTiming] = useState<CraftTaskTiming>('before_assembly');
  const [formSource, setFormSource] = useState<'in_house' | 'market'>('market');
  const [formStaffId, setFormStaffId] = useState('');
  const [formVendorName, setFormVendorName] = useState('');
  const [formVendorPhone, setFormVendorPhone] = useState('');
  const [formDueDate, setFormDueDate] = useState('');
  const [formThreadCode, setFormThreadCode] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formFee, setFormFee] = useState('');
  const [formStatus, setFormStatus] = useState<CraftTaskStatus>('pending');

  const startEdit = () => {
    if (resolvedTask) {
      setFormType(resolvedTask.type || 'embroidery');
      setFormTiming(resolvedTask.timing || 'before_assembly');
      if (resolvedTask.assignedStaffId) {
        setFormSource('in_house');
        setFormStaffId(resolvedTask.assignedStaffId);
      } else {
        setFormSource('market');
        setFormStaffId('');
      }
      setFormVendorName(resolvedTask.vendorName || '');
      setFormVendorPhone(resolvedTask.vendorPhone || '');
      setFormDueDate(resolvedTask.expectedReturnDate || '');
      setFormThreadCode(resolvedTask.threadOrColorCode || '');
      setFormNotes(resolvedTask.notes || '');
      setFormStatus(resolvedTask.status || 'pending');
    } else {
      setFormType('embroidery');
      setFormTiming('before_assembly');
      setFormSource('market');
      setFormStaffId('');
      setFormVendorName('');
      setFormVendorPhone('');
      setFormDueDate('');
      setFormThreadCode('');
      setFormNotes('');
      setFormStatus('pending');
    }
    setIsEditing(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const assignedStaff = formSource === 'in_house' ? staffMembers.find((s) => (s.id === formStaffId || s.uid === formStaffId)) : null;
      const parsedFee = parseInt(formFee.replace(/,/g, ''), 10);

      const newTask: CraftTask = {
        required: true,
        type: formType,
        timing: formTiming,
        assignedStaffId: formSource === 'in_house' && assignedStaff ? (assignedStaff.uid || assignedStaff.id) : undefined,
        assignedStaffName: formSource === 'in_house' && assignedStaff ? assignedStaff.name : undefined,
        vendorName: formSource === 'market' ? formVendorName.trim() || undefined : undefined,
        vendorPhone: formSource === 'market' ? formVendorPhone.trim() || undefined : undefined,
        expectedReturnDate: formDueDate || undefined,
        threadOrColorCode: formThreadCode.trim() || undefined,
        notes: formNotes.trim() || undefined,
        status: formStatus,
      };

      // Also generate a clean legacy string tag for full backward compatibility
      const legacyTiming = formTiming === 'after_assembly' ? 'After Sewing' : 'Before Sewing';
      const legacyStatus = formStatus === 'completed' ? 'Returned & Inspected' : 'With Artisan';
      const typeLabel = CRAFT_TYPE_OPTIONS.find((o) => o.value === formType)?.label || formType;
      const artisanName = formSource === 'in_house' ? assignedStaff?.name || '' : formVendorName.trim();
      const updatedDetails = updateOrderDetailsWithEmbellishment(order.orderDetails || '', {
        type: typeLabel,
        timing: legacyTiming as any,
        status: legacyStatus as any,
        artisan: artisanName,
        phone: formSource === 'market' ? formVendorPhone.trim() : undefined,
        due: formDueDate || undefined,
        cost: !isNaN(parsedFee) && parsedFee > 0 ? parsedFee : undefined,
        notes: [formThreadCode ? `Thread: ${formThreadCode.trim()}` : null, formNotes.trim()].filter(Boolean).join(' | '),
      });

      if (onUpdate) {
        await onUpdate(newTask, updatedDetails);
      }
      setIsEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (newStatus: CraftTaskStatus) => {
    if (!resolvedTask) return;
    setSaving(true);
    try {
      const updatedTask: CraftTask = {
        ...resolvedTask,
        status: newStatus,
      };

      const legacyStatus = newStatus === 'completed' ? 'Returned & Inspected' : 'With Artisan';
      const legacyMatch = parseEmbellishmentData(order.orderDetails || '');
      const updatedDetails = legacyMatch
        ? updateOrderDetailsWithEmbellishment(order.orderDetails || '', {
            ...legacyMatch,
            status: legacyStatus as any,
          })
        : undefined;

      if (onUpdate) {
        await onUpdate(updatedTask, updatedDetails);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!window.confirm('Remove craft work tracker from this order?')) return;
    setSaving(true);
    try {
      const updatedDetails = updateOrderDetailsWithEmbellishment(order.orderDetails || '', null);
      if (onUpdate) {
        await onUpdate(null, updatedDetails);
      }
      setIsEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const orderRef = (order.id || '').slice(0, 4).toUpperCase();
  const craftName = CRAFT_TYPE_OPTIONS.find((c) => c.value === resolvedTask?.type)?.label || 'Specialty Craft';
  const performerName = resolvedTask?.assignedStaffName || resolvedTask?.vendorName || 'Artisan';
  const whatsappMessage = `Hello ${performerName}, checking in from the workshop regarding the ${craftName} for order #${orderRef}. Please let us know when it will be ready for pickup.`;

  return (
    <section className={styles.card}>
      {/* Header */}
      <div className={styles.headerRow}>
        <div className={styles.titleGroup}>
          <div className={styles.titleRow}>
            <Symbol name="palette" size={16} className={styles.titleIcon} />
            <h3 className={styles.cardTitle}>Specialty Craft &amp; Embroidery</h3>
          </div>
          <span className={styles.cardSubtitle}>
            Computer embroidery, hand beading, stoning, and monogramming tracker
          </span>
        </div>

        {resolvedTask && !isEditing && (
          <div className={styles.headerActions}>
            <span
              className={
                resolvedTask.status === 'completed'
                  ? styles.statusPillCompleted
                  : resolvedTask.status === 'in_progress'
                  ? styles.statusPillActive
                  : styles.statusPillPending
              }
            >
              <Symbol
                name={
                  resolvedTask.status === 'completed'
                    ? 'check'
                    : resolvedTask.status === 'in_progress'
                    ? 'hourglass_empty'
                    : 'schedule'
                }
                size={12}
              />
              <span>
                {resolvedTask.status === 'completed'
                  ? 'Returned & Inspected'
                  : resolvedTask.status === 'in_progress'
                  ? 'With Artisan / Market'
                  : 'Pending Floor Action'}
              </span>
            </span>
          </div>
        )}
      </div>

      {/* State A: Empty */}
      {!resolvedTask && !isEditing && (
        <div className={styles.emptyState}>
          <div className={styles.emptyTextGroup}>
            <span className={styles.emptyTitle}>No specialty craft work recorded</span>
            <span className={styles.emptyDesc}>
              Track computer embroidery, beading, or stoning before or after sewing.
            </span>
          </div>
          <button type="button" className={styles.addBtn} onClick={startEdit}>
            <Symbol name="add" size={14} />
            <span>Add Craft Work</span>
          </button>
        </div>
      )}

      {/* State B: Active Card */}
      {resolvedTask && !isEditing && (
        <>
          {/* Quick Action Floor Controls */}
          <div className={styles.quickActionBar}>
            {resolvedTask.status !== 'completed' ? (
              <button
                type="button"
                className={styles.actionBtnPrimary}
                onClick={() => handleToggleStatus('completed')}
                disabled={saving}
              >
                <Symbol name="check" size={14} />
                <span>Mark Returned &amp; Inspected</span>
              </button>
            ) : (
              <button
                type="button"
                className={styles.actionBtnRevert}
                onClick={() => handleToggleStatus('in_progress')}
                disabled={saving}
              >
                <Symbol name="undo" size={14} />
                <span>Send to Artisan</span>
              </button>
            )}

            {resolvedTask.vendorPhone && (
              <a
                href={getWhatsAppLink(resolvedTask.vendorPhone, whatsappMessage)}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.actionBtnWhatsapp}
              >
                <WhatsappIcon size={14} />
                <span>WhatsApp {resolvedTask.vendorName ? resolvedTask.vendorName.split(' ')[0] : 'Artisan'}</span>
              </a>
            )}

            <button type="button" className={styles.actionBtnSecondary} onClick={startEdit}>
              <Symbol name="edit" size={13} />
              <span>Edit Craft Spec</span>
            </button>

            <button
              type="button"
              className={styles.actionBtnDanger}
              onClick={handleRemove}
              title="Remove craft tracker"
              aria-label="Remove craft tracker"
            >
              <Symbol name="close" size={14} />
            </button>
          </div>

          {/* Details Grid */}
          <div className={styles.detailsGrid}>
            <div className={styles.detailTile}>
              <span className={styles.detailLabel}>
                <Symbol name="palette" size={12} /> Craft Type
              </span>
              <span className={`${styles.detailValue} ${styles.detailValueAccent}`}>
                {craftName}
              </span>
            </div>

            <div className={styles.detailTile}>
              <span className={styles.detailLabel}>
                <Symbol name="schedule" size={12} /> Workshop Timing
              </span>
              <span className={styles.detailValue}>
                {resolvedTask.timing === 'before_assembly'
                  ? 'Before Sewing (Flat Panels)'
                  : 'After Sewing (Assembled Garment)'}
              </span>
            </div>

            <div className={styles.detailTile}>
              <span className={styles.detailLabel}>
                <Symbol name="person" size={12} /> Assigned Artisan
              </span>
              <span className={styles.detailValue}>
                {resolvedTask.assignedStaffName || resolvedTask.vendorName || 'Not Assigned'}
              </span>
            </div>

            <div className={styles.detailTile}>
              <span className={styles.detailLabel}>
                <Symbol name="event" size={12} /> Expected Return
              </span>
              <span className={styles.detailValue}>
                {resolvedTask.expectedReturnDate
                  ? new Date(resolvedTask.expectedReturnDate).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })
                  : 'Not set'}
              </span>
            </div>

            {resolvedTask.threadOrColorCode && (
              <div className={styles.detailTile}>
                <span className={styles.detailLabel}>
                  <Symbol name="palette" size={12} /> Thread / Color Code
                </span>
                <span className={styles.detailValue}>{resolvedTask.threadOrColorCode}</span>
              </div>
            )}
          </div>

          {/* Motif & Pattern notes */}
          {resolvedTask.notes && (
            <div className={styles.notesBlock}>
              <span className={styles.notesLabel}>Placement &amp; Motif Instructions</span>
              <p className={styles.notesText}>{resolvedTask.notes}</p>
            </div>
          )}
        </>
      )}

      {/* State C: Edit Form */}
      {isEditing && (
        <div className={styles.formContainer}>
          <div>
            <span className={styles.formSectionTitle}>Craft Type</span>
            <div className={styles.pillSelectorGroup}>
              {CRAFT_TYPE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`${styles.presetPill} ${formType === opt.value ? styles.presetPillSelected : ''}`}
                  onClick={() => setFormType(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className={styles.formSectionTitle}>Workshop Timing</span>
            <div className={styles.pillSelectorGroup}>
              {TIMING_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`${styles.presetPill} ${formTiming === opt.value ? styles.presetPillSelected : ''}`}
                  onClick={() => setFormTiming(opt.value)}
                  title={opt.hint}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className={styles.formSectionTitle}>Who is performing this work?</span>
            <div className={styles.sourceToggleRow}>
              <button
                type="button"
                className={`${styles.presetPill} ${formSource === 'market' ? styles.presetPillSelected : ''}`}
                onClick={() => setFormSource('market')}
              >
                Outside Market Artisan
              </button>
              <button
                type="button"
                className={`${styles.presetPill} ${formSource === 'in_house' ? styles.presetPillSelected : ''}`}
                onClick={() => setFormSource('in_house')}
              >
                In-House Workshop Staff
              </button>
            </div>
          </div>

          {formSource === 'in_house' ? (
            <div>
              <label className={styles.formSectionTitle} htmlFor="inHouseStaffSelect">Select Workshop Staff</label>
              <select
                id="inHouseStaffSelect"
                className={styles.selectInput}
                value={formStaffId}
                onChange={(e) => setFormStaffId(e.target.value)}
              >
                <option value="">-- Choose Artisan --</option>
                {staffMembers.map((staff) => {
                  const staffId = staff.uid || staff.id;
                  return (
                    <option key={staffId} value={staffId}>
                      {staff.name} {staff.role ? `(${staff.role})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          ) : (
            <div className={styles.formGrid}>
              <Input
                label="Artisan / Vendor Name"
                value={formVendorName}
                onChange={(e) => setFormVendorName(e.target.value)}
                placeholder="e.g. Mama Aisha Balogun, Ibrahim Machine"
              />
              <Input
                label="Artisan WhatsApp / Phone"
                value={formVendorPhone}
                onChange={(e) => setFormVendorPhone(e.target.value)}
                placeholder="e.g. 08012345678"
              />
              <MoneyInput
                label={`Agreed Artisan Fee (${currency || 'NGN'})`}
                value={formFee}
                onChange={setFormFee}
                placeholder="0"
              />
            </div>
          )}

          <div className={styles.formGrid}>
            <Input
              label="Expected Return Date"
              type="date"
              value={formDueDate}
              onChange={(e) => setFormDueDate(e.target.value)}
            />
            <Input
              label="Thread or Color Code"
              value={formThreadCode}
              onChange={(e) => setFormThreadCode(e.target.value)}
              placeholder="e.g. DMC Gold #3852, Royal Blue 04"
            />
          </div>

          <Input
            label="Motif & Placement Notes"
            value={formNotes}
            onChange={(e) => setFormNotes(e.target.value)}
            placeholder="e.g. Chest motif on front left, collar tips, and both sleeve cuffs"
          />

          <div className={styles.formActions}>
            <Button variant="ghost" onClick={() => setIsEditing(false)}>
              Cancel
            </Button>
            <Button variant="primary" loading={saving} onClick={handleSave}>
              Save Craft Details
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
