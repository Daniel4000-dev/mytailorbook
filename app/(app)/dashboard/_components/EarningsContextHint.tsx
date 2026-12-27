'use client';

import Symbol from '@/components/ui/Symbol/Symbol';
import { formatCurrency } from '@/lib/formatters';
import styles from './EarningsContextHint.module.css';

export interface EarningsContextHintProps {
  collected: number;
  collectedFromThisMonthOrders: number;
  collectedFromEarlierOrders: number;
  lastMonthCollected: number;
  lifetimeCollected: number;
  currentMonthLabel: string;
  lastMonthLabel: string;
  currency?: string;
  hideFigures?: boolean;
  compact?: boolean;
  onOpenReports: () => void;
}

/**
 * Plain-English context pill shown directly under "Collected This Month" on both
 * Mobile and Desktop Owner Dashboards so tailors immediately understand:
 * 1. Why the number resets to ₦0 on the 1st of a new month (and that prior months'
 *    earnings are safely preserved in Reports).
 * 2. When this month's cash includes balances collected from earlier months' orders.
 */
export default function EarningsContextHint({
  collected,
  collectedFromThisMonthOrders,
  collectedFromEarlierOrders,
  lastMonthCollected,
  lifetimeCollected,
  currentMonthLabel,
  lastMonthLabel,
  currency,
  hideFigures = false,
  compact = false,
  onOpenReports,
}: EarningsContextHintProps) {
  const fmt = (amount: number) => (hideFigures ? '******' : formatCurrency(amount, currency));

  let copy: string | null = null;
  let iconName: 'history' | 'info' = 'info';

  if (collected === 0 && lifetimeCollected > 0) {
    iconName = 'history';
    if (lastMonthCollected > 0) {
      copy = `New month (${currentMonthLabel}) · ${lastMonthLabel} (${fmt(lastMonthCollected)}) is saved in Reports`;
    } else {
      copy = `New month (${currentMonthLabel}) · ${fmt(lifetimeCollected)} past earnings saved in Reports`;
    }
  } else if (collected > 0 && collectedFromEarlierOrders > 0) {
    if (collectedFromThisMonthOrders > 0) {
      copy = `${fmt(collectedFromThisMonthOrders)} from ${currentMonthLabel} orders · ${fmt(collectedFromEarlierOrders)} from earlier balances`;
    } else {
      copy = `Includes ${fmt(collectedFromEarlierOrders)} balance paid from earlier months`;
    }
  } else if (collected > 0) {
    copy = `Cash received in ${currentMonthLabel} · Resets on the 1st`;
  }

  if (!copy) return null;

  return (
    <button
      type="button"
      className={`${styles.hintBtn} ${compact ? styles.hintBtnCompact : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onOpenReports();
      }}
      title="View full monthly earnings history in Reports"
    >
      <Symbol name={iconName} size={13} />
      <span className={styles.hintText}>{copy}</span>
      <Symbol name="chevron_right" size={13} />
    </button>
  );
}
