'use client';

import { useCallback, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useToast } from '@/contexts/ToastContext';
import { retryPastDuePaymentAction } from '@/app/actions/payments';
import {
  getSubscriptionNoticeState,
  type SubscriptionExpiryReason,
  type SubscriptionNoticeState,
} from '@/lib/subscription';
import { ROUTES } from '@/lib/routes';
import Button from '@/components/ui/Button/Button';
import Symbol from '@/components/ui/Symbol/Symbol';
import UpgradeModal from '@/components/settings/UpgradeModal/UpgradeModal';
import styles from './SubscriptionNotice.module.css';

function writeAckToStorage(ackKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ackKey, '1');
  } catch {
    // Private browsing or storage quota errors must never block dismissal.
  }
}

function readSessionAck(ackKey: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(ackKey) === '1';
  } catch {
    return false;
  }
}

function writeSessionAck(ackKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(ackKey, '1');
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
  const router = useRouter();
  const { user, loading: authLoading, logout } = useAuth();
  const { currentShop, shops, isLoaded, refreshShop, refreshBranches } = useData();

  const billingShop = useMemo(
    () => (shops ?? []).find((s) => s.isPrimary) ?? currentShop,
    [shops, currentShop]
  );

  const notice = useMemo(
    () => getSubscriptionNoticeState(billingShop),
    [billingShop]
  );

  const isOwner = user?.role === 'OrgAdmin';

  const handleContinueFree = useCallback(() => {
    if (!isOwner || notice.kind !== 'expired') return;
    writeAckToStorage(notice.ackKey);
  }, [isOwner, notice]);

  const handleRenew = useCallback(() => {
    router.push(ROUTES.settingsBilling);
  }, [router]);

  const handleCheckAgain = useCallback(() => {
    refreshBranches();
    refreshShop();
  }, [refreshBranches, refreshShop]);

  // Full-screen blocking NEVER takes over for workshop owners (OrgAdmin),
  // because Free users always have access to Free features. Only non-owner
  // team/staff seats (a Pro-only feature) remain locked when Pro expires.
  const shouldBlock =
    isLoaded &&
    !authLoading &&
    Boolean(user) &&
    notice.kind === 'expired' &&
    !isOwner;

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

          <div className={styles.modalActions}>
            {onLogout && (
              <Button
                variant="secondary"
                size="md"
                className={styles.modalActionBtn}
                onClick={onLogout}
              >
                Log Out
              </Button>
            )}
            {onCheckAgain && (
              <Button
                variant="primary"
                size="md"
                className={styles.modalActionBtn}
                onClick={onCheckAgain}
              >
                Check Again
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
  const { currentShop, shops, isLoaded, refreshShop } = useData();
  const { showToast } = useToast();
  const [dismissedModalKey, setDismissedModalKey] = useState<string | null>(null);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [retryingCharge, setRetryingCharge] = useState(false);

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
    const modalAckKey = `mtb_past_due_modal_session_${billingShop?.id || 'org'}_${notice.daysLeft}`;
    const isModalDismissed =
      dismissedModalKey === modalAckKey || readSessionAck(modalAckKey);

    const handleDismissModal = () => {
      writeSessionAck(modalAckKey);
      setDismissedModalKey(modalAckKey);
    };

    const handleRenewNow = async () => {
      if (retryingCharge) return;
      setRetryingCharge(true);
      try {
        const res = await retryPastDuePaymentAction();
        if ('success' in res && res.success) {
          writeSessionAck(modalAckKey);
          setDismissedModalKey(modalAckKey);
          showToast('Renewal payment successful — your Pro plan is active.', 'success');
          refreshShop();
          router.refresh();
          return;
        }
        if ('needsCheckout' in res && res.needsCheckout) {
          if (res.error) {
            showToast(res.error, 'info');
          }
          writeSessionAck(modalAckKey);
          setDismissedModalKey(modalAckKey);
          setUpgradeModalOpen(true);
          return;
        }
        showToast(('error' in res && res.error) || 'Could not process renewal right now.', 'error');
      } catch {
        writeSessionAck(modalAckKey);
        setDismissedModalKey(modalAckKey);
        setUpgradeModalOpen(true);
      } finally {
        setRetryingCharge(false);
      }
    };

    return (
      <>
        {!isModalDismissed && (
          <div
            className={styles.modalBackdrop}
            role="dialog"
            aria-modal="true"
            aria-labelledby="past-due-modal-title"
            data-testid="subscription-past-due-modal"
          >
            <div className={styles.modalCard}>
              <div className={styles.brandRow}>
                <div className={styles.iconBadge}>
                  <Symbol name="credit_card_off" size={28} />
                </div>
                <span className={styles.modalCountdown}>
                  {isOwner
                    ? `${daysText} remaining before Free plan`
                    : `Team access pauses in ${daysText}`}
                </span>
              </div>

              <div className={styles.header}>
                <h2 id="past-due-modal-title" className={styles.title}>
                  Renewal payment failed
                </h2>
                <p className={styles.subtitle}>
                  {isOwner
                    ? `We couldn't charge your card on file for your Pro subscription. Please update your payment method within ${daysText} to avoid reverting to the Free plan.`
                    : `Your workshop's renewal payment failed. Team access will pause in ${daysText} unless the workshop owner updates billing.`}
                </p>
              </div>

              <div className={styles.modalActions}>
                <Button
                  variant="secondary"
                  size="md"
                  className={styles.modalActionBtn}
                  onClick={handleDismissModal}
                >
                  Cancel
                </Button>
                {isOwner && (
                  <Button
                    variant="primary"
                    size="md"
                    className={styles.modalActionBtn}
                    loading={retryingCharge}
                    onClick={handleRenewNow}
                  >
                    Renew Now
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}

        {isOwner && upgradeModalOpen && (
          <UpgradeModal
            isOpen={upgradeModalOpen}
            onClose={() => setUpgradeModalOpen(false)}
            title="Renew Your Pro Plan"
            reason={`Your renewal payment could not be completed. Enter your card below within ${daysText} to keep all Pro workshop features active.`}
            returnPath={`${pathname || ROUTES.dashboard}?payment=success`}
            upgradeSource="billing_page"
            ctaLabel="Renew Pro Plan"
            dismissLabel="Cancel"
          />
        )}
      </>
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
            <Button
              variant="secondary"
              size="sm"
              onClick={() => router.push(ROUTES.settingsBilling)}
            >
              Manage Pause
            </Button>
          )}
        </div>
      </div>
    );
  }

  return null;
}
