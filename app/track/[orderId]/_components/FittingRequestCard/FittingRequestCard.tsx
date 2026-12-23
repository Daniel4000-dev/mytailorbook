'use client';

import { useState } from 'react';
import { submitFittingRequestAction, type PendingFittingRequest } from '@/app/public-actions';
import {
  FITTING_TIME_SLOTS,
  formatShortFittingDate,
  type FittingDateWindow,
  type FittingTimeSlotId,
} from '@/lib/fittingWindow';
import Symbol from '@/components/ui/Symbol/Symbol';
import styles from './FittingRequestCard.module.css';

interface FittingRequestCardProps {
  orderId: string;
  shopName: string;
  window: FittingDateWindow;
  initialRequest?: PendingFittingRequest | null;
}

export default function FittingRequestCard({
  orderId,
  shopName,
  window,
  initialRequest,
}: FittingRequestCardProps) {
  const [savedRequest, setSavedRequest] = useState<PendingFittingRequest | null>(initialRequest ?? null);
  const [isEditing, setIsEditing] = useState(!initialRequest);
  const [preferredDate, setPreferredDate] = useState(
    initialRequest?.date && initialRequest.date >= window.minDate && initialRequest.date <= window.maxDate
      ? initialRequest.date
      : window.minDate
  );
  const availableSlots = FITTING_TIME_SLOTS.filter((s) =>
    window.allowedSlots && window.allowedSlots.length > 0
      ? window.allowedSlots.includes(s.id)
      : true
  );
  const [timeSlot, setTimeSlot] = useState<FittingTimeSlotId>(
    initialRequest?.timeSlot && availableSlots.some((s) => s.id === initialRequest.timeSlot)
      ? initialRequest.timeSlot
      : availableSlots[0]?.id || 'afternoon'
  );
  const [note, setNote] = useState(initialRequest?.note || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preferredDate) {
      setError('Please select your preferred fitting date.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await submitFittingRequestAction(orderId, {
        preferredDate,
        timeSlot,
        note: note.trim() || undefined,
      });
      if (!res.success || !res.request) {
        setError(res.error || 'Could not send fitting request. Please try again.');
        return;
      }
      setSavedRequest(res.request);
      setIsEditing(false);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className={styles.card}>
      <div className={styles.headerRow}>
        <div>
          <h3 className={styles.title}>
            <Symbol name="event_available" size={18} />
            <span>Request a Fitting Date</span>
          </h3>
          <p className={styles.subtitle}>
            Pick a preferred day between {formatShortFittingDate(window.minDate)} and{' '}
            {formatShortFittingDate(window.maxDate)}. {shopName} will confirm your slot.
          </p>
        </div>
        {savedRequest && !isEditing && (
          <span className={styles.pendingBadge}>Pending Confirmation</span>
        )}
      </div>

      {savedRequest && !isEditing ? (
        <div className={styles.summaryBox}>
          <div className={styles.summaryMeta}>
            <strong>{formatShortFittingDate(savedRequest.date)}</strong>
            <span>{savedRequest.timeLabel}</span>
            {savedRequest.note && <span className={styles.summaryNote}>&ldquo;{savedRequest.note}&rdquo;</span>}
          </div>
          <button
            type="button"
            className={styles.changeBtn}
            onClick={() => setIsEditing(true)}
          >
            Request Different Date
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.fieldGroup}>
            <label htmlFor="fitting-date-input" className={styles.label}>
              Preferred Date
            </label>
            <input
              id="fitting-date-input"
              type="date"
              className={styles.dateInput}
              min={window.minDate}
              max={window.maxDate}
              value={preferredDate}
              onChange={(e) => setPreferredDate(e.target.value)}
              required
            />
          </div>

          <div className={styles.fieldGroup}>
            <span className={styles.label}>Preferred Time</span>
            <div className={styles.slotGrid}>
              {availableSlots.map((slot) => (
                <button
                  key={slot.id}
                  type="button"
                  className={`${styles.slotBtn} ${timeSlot === slot.id ? styles.slotBtnActive : ''}`}
                  onClick={() => setTimeSlot(slot.id)}
                >
                  {slot.label.split(' ')[0]}
                  <span className={styles.slotHours}>{slot.label.slice(slot.label.indexOf('('))}</span>
                </button>
              ))}
            </div>
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="fitting-note-input" className={styles.label}>
              Optional Note
            </label>
            <input
              id="fitting-note-input"
              type="text"
              className={styles.noteInput}
              placeholder="e.g. I can come around 2pm after work"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          {error && <p className={styles.error}>{error}</p>}

          <div className={styles.actionsRow}>
            <button type="submit" className={styles.submitBtn} disabled={submitting}>
              {submitting && <Symbol name="progress_activity" size={16} className="global-spinner" />}
              <span>{submitting ? 'Sending Request...' : 'Request Fitting Date'}</span>
            </button>
            {savedRequest && (
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={() => setIsEditing(false)}
                disabled={submitting}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}

