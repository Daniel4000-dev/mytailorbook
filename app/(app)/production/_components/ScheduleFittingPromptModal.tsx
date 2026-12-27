'use client';

import { useState, useEffect } from 'react';
import BottomSheet from '@/components/ui/BottomSheet/BottomSheet';
import Button from '@/components/ui/Button/Button';
import Avatar from '@/components/ui/Avatar/Avatar';
import Symbol from '@/components/ui/Symbol/Symbol';
import WhatsappIcon from '@/components/ui/WhatsappIcon/WhatsappIcon';
import {
  FITTING_TIME_SLOTS,
  resolveFittingDateWindow,
  type FittingTimeSlotId,
} from '@/lib/fittingWindow';
import type { Order, Customer } from '@/lib/types';
import styles from './ScheduleFittingPromptModal.module.css';

export interface CustomerFittingWindowPayload {
  startDate: string;
  endDate: string;
  allowedSlots: FittingTimeSlotId[];
  sendWhatsApp: boolean;
}

interface ScheduleFittingPromptModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: Order | null;
  customer: Customer | null;
  onConfirmSchedule: (date: string, time: string, sendWhatsApp: boolean) => Promise<void>;
  onOfferCustomerWindow?: (payload: CustomerFittingWindowPayload) => Promise<void>;
  onSkipFitting: () => void;
}

const TIME_PRESETS = [
  { label: '10:00 AM', value: '10:00' },
  { label: '12:00 PM', value: '12:00' },
  { label: '02:00 PM', value: '14:00' },
  { label: '04:00 PM', value: '16:00' },
];

export default function ScheduleFittingPromptModal({
  isOpen,
  onClose,
  order,
  customer,
  onConfirmSchedule,
  onOfferCustomerWindow,
  onSkipFitting,
}: ScheduleFittingPromptModalProps) {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const defaultDateStr = tomorrow.toISOString().split('T')[0];

  const in2Days = new Date();
  in2Days.setDate(in2Days.getDate() + 2);
  const in2DaysStr = in2Days.toISOString().split('T')[0];

  const saturday = new Date();
  const dayOfWeek = saturday.getDay();
  const daysUntilSat = (6 - dayOfWeek + 7) % 7 || 7;
  saturday.setDate(saturday.getDate() + daysUntilSat);
  const saturdayStr = saturday.toISOString().split('T')[0];

  const DATE_PRESETS = [
    { label: 'Tomorrow', value: defaultDateStr },
    { label: 'In 2 Days', value: in2DaysStr },
    { label: 'This Saturday', value: saturdayStr },
  ];

  const [mode, setMode] = useState<'customer_pick' | 'fixed'>(
    onOfferCustomerWindow ? 'customer_pick' : 'fixed'
  );
  const [date, setDate] = useState(defaultDateStr);
  const [selectedTime, setSelectedTime] = useState('14:00');
  const [windowStart, setWindowStart] = useState(defaultDateStr);
  const [windowEnd, setWindowEnd] = useState(saturdayStr);
  const [allowedSlots, setAllowedSlots] = useState<FittingTimeSlotId[]>([
    'morning',
    'afternoon',
    'evening',
  ]);
  const [sendWhatsApp, setSendWhatsApp] = useState(!!customer?.whatsappNumber);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen || !order) return;
    const resolved = resolveFittingDateWindow({
      status: 'Ready',
      dueDate: order.dueDate,
      metadata: order.metadata,
    });
    setWindowStart(resolved.minDate);
    setWindowEnd(resolved.maxDate);
    setAllowedSlots(resolved.allowedSlots);
    setSendWhatsApp(!!customer?.whatsappNumber);
    setMode(onOfferCustomerWindow ? 'customer_pick' : 'fixed');
  }, [isOpen, order, customer?.whatsappNumber, onOfferCustomerWindow]);

  if (!order) return null;

  const clientName = customer?.fullName || order.customerName || 'Client';
  const hasPhone = !!customer?.whatsappNumber;

  const toggleSlot = (slotId: FittingTimeSlotId) => {
    setAllowedSlots((prev) => {
      if (prev.includes(slotId)) {
        // Keep at least one time slot selected
        return prev.length > 1 ? prev.filter((s) => s !== slotId) : prev;
      }
      return [...prev, slotId];
    });
  };

  const handleConfirm = async () => {
    setIsSubmitting(true);
    try {
      if (mode === 'customer_pick' && onOfferCustomerWindow) {
        const safeEnd = windowEnd >= windowStart ? windowEnd : windowStart;
        await onOfferCustomerWindow({
          startDate: windowStart,
          endDate: safeEnd,
          allowedSlots,
          sendWhatsApp: sendWhatsApp && hasPhone,
        });
      } else {
        await onConfirmSchedule(date, selectedTime, sendWhatsApp && hasPhone);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      variant="modal"
      title="Garment Ready for Try-On"
    >
      <div className={styles.modalContent}>
        {/* Order Preview Card */}
        <div className={styles.orderPreviewCard}>
          <div className={styles.previewAvatar}>
            <Avatar name={clientName} size="md" shape="squircle" />
          </div>
          <div className={styles.previewInfo}>
            <h3 className={styles.clientName}>{clientName}</h3>
            <p className={styles.orderDetails}>{order.orderDetails || order.styleName || 'Custom Outfit'}</p>
            <div className={styles.metaRow}>
              <span className={styles.readyBadge}>Moving to Ready</span>
              {order.dueDate && (
                <span className={styles.dueBadge}>
                  Due: {new Date(order.dueDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Mode Switch: Let Customer Pick vs. Set Fixed Date */}
        {onOfferCustomerWindow && (
          <div className={styles.modeSegment} role="tablist" aria-label="Fitting scheduling mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'customer_pick'}
              className={`${styles.modeTab} ${mode === 'customer_pick' ? styles.modeTabActive : ''}`}
              onClick={() => setMode('customer_pick')}
            >
              Let Customer Pick
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'fixed'}
              className={`${styles.modeTab} ${mode === 'fixed' ? styles.modeTabActive : ''}`}
              onClick={() => setMode('fixed')}
            >
              Set Fixed Date
            </button>
          </div>
        )}

        {mode === 'customer_pick' && onOfferCustomerWindow ? (
          <>
            {/* Tailor-Controlled Available Date Range */}
            <div className={styles.fieldSection}>
              <span className={styles.fieldLabel}>Available Fitting Dates</span>
              <div className={styles.rangeGrid}>
                <label className={styles.rangeField}>
                  <span className={styles.rangeSubLabel}>From</span>
                  <input
                    type="date"
                    className={styles.dateInput}
                    value={windowStart}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setWindowStart(nextStart);
                      if (windowEnd < nextStart) setWindowEnd(nextStart);
                    }}
                  />
                </label>
                <label className={styles.rangeField}>
                  <span className={styles.rangeSubLabel}>To</span>
                  <input
                    type="date"
                    className={styles.dateInput}
                    min={windowStart}
                    value={windowEnd}
                    onChange={(e) => setWindowEnd(e.target.value)}
                  />
                </label>
              </div>
            </div>

            {/* Tailor-Controlled Preferred Time Slots */}
            <div className={styles.fieldSection}>
              <span className={styles.fieldLabel}>Time Slots Client Can Choose From</span>
              <div className={styles.slotChipsGrid}>
                {FITTING_TIME_SLOTS.map((slot) => {
                  const isActive = allowedSlots.includes(slot.id);
                  const shortTitle = slot.label.split(' ')[0];
                  const hours = slot.label.slice(slot.label.indexOf('('));
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      className={`${styles.slotChoiceBtn} ${isActive ? styles.slotChoiceBtnActive : ''}`}
                      onClick={() => toggleSlot(slot.id)}
                      aria-pressed={isActive}
                    >
                      <span>{shortTitle}</span>
                      <span className={styles.slotChoiceHours}>{hours}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Fixed Date Selector */}
            <div className={styles.fieldSection}>
              <label className={styles.fieldLabel} htmlFor="fittingDate">
                Fitting Date
              </label>
              <div className={styles.datePresetsRow}>
                {DATE_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    className={`${styles.dateChip} ${date === preset.value ? styles.dateChipActive : ''}`}
                    onClick={() => setDate(preset.value)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <input
                id="fittingDate"
                type="date"
                className={styles.dateInput}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>

            {/* Fixed Time Selector Chips */}
            <div className={styles.fieldSection}>
              <label className={styles.fieldLabel}>Suggested Time Slot</label>
              <div className={styles.timePresetsRow}>
                {TIME_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    className={`${styles.timeChip} ${selectedTime === preset.value ? styles.timeChipActive : ''}`}
                    onClick={() => setSelectedTime(preset.value)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* WhatsApp Notification Toggle */}
        {hasPhone && (
          <div className={styles.whatsappToggleCard}>
            <div className={styles.whatsappLeft}>
              <WhatsappIcon size={20} />
              <div>
                <p className={styles.whatsappTitle}>
                  {mode === 'customer_pick'
                    ? 'Send Fitting Options on WhatsApp'
                    : 'Send WhatsApp Fitting Invitation'}
                </p>
                <p className={styles.whatsappDesc}>
                  {mode === 'customer_pick'
                    ? 'Sends their live tracking link so they can pick a preferred day and time'
                    : 'Auto-drafts appointment time and workshop address'}
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              className={styles.checkboxInput}
              checked={sendWhatsApp}
              onChange={(e) => setSendWhatsApp(e.target.checked)}
              aria-label="Send WhatsApp Fitting Invitation"
            />
          </div>
        )}

        {/* Action Buttons */}
        <div className={styles.buttonGroup}>
          <Button
            variant="primary"
            size="md"
            className={styles.scheduleBtn}
            onClick={handleConfirm}
            loading={isSubmitting}
            icon={<Symbol name="checkroom" size={16} />}
          >
            {mode === 'customer_pick' && onOfferCustomerWindow
              ? 'Send Fitting Options & Mark Ready'
              : 'Schedule Fitting & Mark Ready'}
          </Button>

          <button
            type="button"
            className={styles.skipBtn}
            onClick={onSkipFitting}
            disabled={isSubmitting}
          >
            Skip (Direct Ready for Pickup)
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
