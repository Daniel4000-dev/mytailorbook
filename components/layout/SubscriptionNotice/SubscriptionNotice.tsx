'use client';

import { useCallback, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import {
  getSubscriptionNoticeState,
  type SubscriptionExpiryReason,
  type SubscriptionNoticeState,
} from '@/lib/subscription';
import { ROUTES } from '@/lib/routes';
import Button from '@/components/ui/Button/Button';
import Symbol from '@/components/ui/Symbol/Symbol';
import styles from './SubscriptionNotice.module.css';

function readAckFromStorage(ackKey: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(ackKey) === '1';
  } catch {
    return false;
  }
}

function writeAckToStorage(ackKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ackKey, '1');
  } catch {
    // Private browsing or storage quota errors must never block dismissal.
  }
}

function formatDateLabel(iso?: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return null;
  return date.toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function getOwnerExpiryCopy(
  reason: SubscriptionExpiryReason,
  shopName?: string,
  formattedEndDate?: string | null,
  formattedResumeDate?: string | null
) {
  const workspace = shopName ? `${shopName}'s` : 'Your';
  const dateClause = formattedEndDate ? ` on ${formattedEndDate}` : '';

  switch (reason) {
    case 'payment_failed':
      return {
        eyebrow: 'MyStitchBook Billing',
        icon: 'credit_card_off',
        title: 'Your Pro subscription has ended',
        subtitle: `${workspace} renewal payment could not be completed${dateClause}, so Pro features have been paused. Renew anytime to restore unlimited access.`,
        ctaLabel: 'Renew Pro Plan',
      };
    case 'trial_ended':
      return {
        eyebrow: 'MyStitchBook Trial',
        icon: 'schedule',
        title: 'Your free trial has ended',
        subtitle: `${workspace} 30-day Pro trial ended${dateClause}. Subscribe now to keep unlimited orders, team access, and reports, or continue on the Free plan.`,
        ctaLabel: 'Subscribe to Pro',
      };
    case 'paused':
      return {
        eyebrow: 'Subscription Paused',
        icon: 'pause_circle',
        title: 'Your Pro subscription is paused',
        subtitle: formattedResumeDate
          ? `${workspace} paid period has ended and your pause is active. Your catalogue photos and albums remain 100% protected. Scheduled to resume on ${formattedResumeDate}.`
          : `${workspace} subscription is currently paused. Your catalogue photos and albums remain 100% protected. Resume anytime to restore full workshop tools.`,
        ctaLabel: 'Resume Pro Plan',
      };
    case 'canceled':
      return {
        eyebrow: 'MyStitchBook Billing',
        icon: 'lock_clock',
        title: 'Your Pro subscription has ended',
        subtitle: `${workspace} canceled billing period ended${dateClause}. You can resubscribe anytime or continue using the Free plan.`,
        ctaLabel: 'Resubscribe to Pro',
      };
    default:
      return {
        eyebrow: 'MyStitchBook Billing',
        icon: 'lock_clock',
        title: 'Your Pro subscription has ended',
        subtitle: `${workspace} Pro access ended${dateClause}. Renew to restore unlimited workshop features, or continue on the Free plan.`,
        ctaLabel: 'Renew Pro Plan',
      };
  }
}

export function useSubscriptionExpiryGate() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading: authLoading, logout } = useAuth();
  const { currentShop, shops, isLoaded, refreshShop, refreshBranches } = useData();
  const [ackedKeys, setAckedKeys] = useState<Record<string, boolean>>({});

  const billingShop = useMemo(
    () => (shops ?? []).find((s) => s.isPrimary) ?? currentShop,
    [shops, currentShop]
  );

  const notice = useMemo(
    () => getSubscriptionNoticeState(billingShop),
    [billingShop]
  );

  const isOwner = user?.role === 'OrgAdmin';
  const isOnBillingPage = pathname === ROUTES.settingsBilling;

  // Only the workshop owner (OrgAdmin) can acknowledge and continue on the Free
  // tier. Team/staff seats are a Pro feature, so staff remain locked until the
  // workshop owner renews or resumes the subscription.
  const isOwnerAcknowledged =
    isOwner && notice.kind === 'expired'
      ? Boolean(ackedKeys[notice.ackKey] || readAckFromStorage(notice.ackKey))
      : false;

  const handleContinueFree = useCallback(() => {
    if (!isOwner || notice.kind !== 'expired') return;
    writeAckToStorage(notice.ackKey);
    setAckedKeys((prev) => ({ ...prev, [notice.ackKey]: true }));
  }, [isOwner, notice]);

  const handleRenew = useCallback(() => {
    router.push(ROUTES.settingsBilling);
  }, [router]);

  const handleCheckAgain = useCallback(() => {
    refreshBranches();
    refreshShop();
  }, [refreshBranches, refreshShop]);

  const shouldBlock =
    isLoaded &&
    !authLoading &&
    Boolean(user) &&
    notice.kind === 'expired' &&
    (!isOwner || (!isOnBillingPage && !isOwnerAcknowledged));

  return {
    shouldBlock,
    notice,
    shopName: billingShop?.name ?? currentShop?.name,
    isOwner,
    handleContinueFree,
    handleRenew,
    handleCheckAgain,
    handleLogout: logout,
  };
}

interface SubscriptionExpiryScreenProps {
  notice: Extract<SubscriptionNoticeState, { kind: 'expired' }>;
  shopName?: string;
  isOwner: boolean;
  onContinueFree: () => void;
  onRenew: () => void;
  onCheckAgain?: () => void;
  onLogout?: () => void;
}

export function SubscriptionExpiryScreen({
  notice,
  shopName,
  isOwner,
  onContinueFree,
  onRenew,
  onCheckAgain,
  onLogout,
}: SubscriptionExpiryScreenProps) {
  const formattedEndDate = formatDateLabel(notice.endedAt);
  const formattedResumeDate = formatDateLabel(notice.resumeAt);
  const isPaused = notice.reason === 'paused';

  if (!isOwner) {
    const workspaceLabel = shopName || 'your workshop';
    return (
      <div
        className={styles.screen}
        data-testid="subscription-expiry-screen"
        role="dialog"
        aria-modal="true"
        aria-labelledby="subscription-expiry-title"
      >
        <div className={styles.card}>
          <div className={styles.brandRow}>
            <span className={styles.eyebrow}>
              {isPaused ? 'Workshop Paused' : 'Team Access Paused'}
            </span>
            <div className={styles.iconBadge}>
              <Symbol name={isPaused ? 'pause_circle' : 'group_off'} size={28} />
            </div>
          </div>

          <div className={styles.header}>
            <h1 id="subscription-expiry-title" className={styles.title}>
              {isPaused
                ? `${shopName ? `${shopName}'s` : 'Workshop'} subscription is paused`
                : 'Team access is currently paused'}
            </h1>
            <p className={styles.subtitle}>
              {isPaused
                ? `Team seats are unavailable while ${workspaceLabel} is paused${formattedResumeDate ? ` (scheduled to resume on ${formattedResumeDate})` : ''}. The Free plan only supports the workshop owner.`
                : `${shopName ? `${shopName}'s` : 'Your workshop’s'} Pro subscription has ended. The Free plan only supports the workshop owner, so staff access is paused until the owner renews.`}
            </p>
          </div>

          <div className={styles.summaryBox}>
            <p className={styles.summaryHeading}>What to do next</p>
            <ul className={styles.summaryList}>
              <li className={styles.summaryItem}>
                <span className={styles.summaryItemIcon}>
                  <Symbol name="notifications_active" size={16} />
                </span>
                <span>Let your workshop owner know to renew or resume the {notice.planName} plan.</span>
              </li>
              <li className={styles.summaryItem}>
                <span className={styles.summaryItemIcon}>
                  <Symbol name="verified_user" size={16} />
                </span>
                <span>Your staff account and assigned order history remain intact and will unlock automatically once renewed.</span>
              </li>
            </ul>
          </div>

          <div className={styles.actions}>
            {onCheckAgain && (
              <Button variant="primary" fullWidth onClick={onCheckAgain}>
                Check Again
              </Button>
            )}
            {onLogout && (
              <Button variant="secondary" fullWidth onClick={onLogout}>
                Log Out
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const copy = getOwnerExpiryCopy(
    notice.reason,
    shopName,
    formattedEndDate,
    formattedResumeDate
  );

  return (
    <div
      className={styles.screen}
      data-testid="subscription-expiry-screen"
      role="dialog"
      aria-modal="true"
      aria-labelledby="subscription-expiry-title"
    >
      <div className={styles.card}>
        <div className={styles.brandRow}>
          <span className={styles.eyebrow}>{copy.eyebrow}</span>
          <div className={styles.iconBadge}>
            <Symbol name={copy.icon} size={28} />
          </div>
        </div>

        <div className={styles.header}>
          <h1 id="subscription-expiry-title" className={styles.title}>
            {copy.title}
          </h1>
          <p className={styles.subtitle}>{copy.subtitle}</p>
        </div>

        <div className={styles.summaryBox}>
          <p className={styles.summaryHeading}>
            {isPaused ? 'While your subscription is paused' : 'What changes on the Free plan'}
          </p>
          <ul className={styles.summaryList}>
            <li className={styles.summaryItem}>
              <span className={styles.summaryItemIcon}>
                <Symbol name="receipt_long" size={16} />
              </span>
              <span>Monthly limit: {notice.freeLimitDescription}</span>
            </li>
            <li className={styles.summaryItem}>
              <span className={styles.summaryItemIcon}>
                <Symbol name="group_off" size={16} />
              </span>
              <span>Staff accounts, advanced reports, and Pro tools are paused until you {isPaused ? 'resume' : 'renew'}.</span>
            </li>
            <li className={styles.summaryItem}>
              <span className={styles.summaryItemIcon}>
                <Symbol name="verified_user" size={16} />
              </span>
              <span>
                {isPaused
                  ? 'Your catalogue photos, customer albums, measurements, and orders remain 100% protected.'
                  : 'All your existing customers, measurements, and orders remain safe.'}
              </span>
            </li>
          </ul>
        </div>

        <div className={styles.actions}>
          <Button variant="primary" fullWidth onClick={onRenew}>
            {copy.ctaLabel}
          </Button>
          <Button variant="secondary" fullWidth onClick={onContinueFree}>
            Continue on Free Plan
          </Button>
        </div>
      </div>
    </div>
  );
}

export function SubscriptionPastDueBanner() {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const { currentShop, shops, isLoaded } = useData();

  const billingShop = useMemo(
    () => (shops ?? []).find((s) => s.isPrimary) ?? currentShop,
    [shops, currentShop]
  );

  const notice = useMemo(
    () => getSubscriptionNoticeState(billingShop),
    [billingShop]
  );

  if (!isLoaded || pathname === ROUTES.settingsBilling) {
    return null;
  }

  const isOwner = user?.role === 'OrgAdmin';

  if (notice.kind === 'past_due') {
    const daysText = `${notice.daysLeft} day${notice.daysLeft === 1 ? '' : 's'}`;
    return (
      <div
        className={`${styles.banner} ${styles.bannerUrgent}`}
        role="alert"
        data-testid="subscription-past-due-banner"
      >
        <div className={styles.bannerInner}>
          <div className={styles.bannerContent}>
            <span className={styles.bannerIcon}>
              <Symbol name="credit_card_off" size={18} />
            </span>
            <p className={styles.bannerText}>
              {isOwner
                ? `Renewal payment failed. You have ${daysText} left before your plan switches to Free.`
                : `Workshop renewal payment failed (${daysText} left before team access pauses). Please notify your workshop owner.`}
            </p>
          </div>
          {isOwner && (
            <button
              type="button"
              className={styles.bannerAction}
              onClick={() => router.push(ROUTES.settingsBilling)}
            >
              Renew Now
            </button>
          )}
        </div>
      </div>
    );
  }

  if (notice.kind === 'paused_scheduled') {
    const proUntilLabel = formatDateLabel(notice.proUntil);
    const resumeLabel = formatDateLabel(notice.resumeAt);
    return (
      <div
        className={styles.banner}
        role="status"
        data-testid="subscription-paused-banner"
      >
        <div className={styles.bannerInner}>
          <div className={styles.bannerContent}>
            <span className={styles.bannerIcon}>
              <Symbol name="pause_circle" size={18} />
            </span>
            <p className={styles.bannerText}>
              {isOwner
                ? `Subscription paused.${proUntilLabel ? ` Pro access continues through ${proUntilLabel}.` : ''}${resumeLabel ? ` Scheduled to resume on ${resumeLabel}.` : ''}`
                : `Workshop subscription is scheduled to pause${proUntilLabel ? ` after ${proUntilLabel}` : ''}.`}
            </p>
          </div>
          {isOwner && (
            <button
              type="button"
              className={`${styles.bannerAction} ${styles.bannerActionSubtle}`}
              onClick={() => router.push(ROUTES.settingsBilling)}
            >
              Manage Pause
            </button>
          )}
        </div>
      </div>
    );
  }

  return null;
}
