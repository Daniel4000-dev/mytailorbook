'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useData } from '@/contexts/DataContext';
import { useToast } from '@/contexts/ToastContext';
import { notifyIfOffline } from '@/lib/offline/requireOnline';
import { useIsDesktop } from '@/lib/hooks/useIsDesktop';
import PageLayout from '@/components/layout/PageLayout/PageLayout';
import TopBar from '@/components/layout/TopBar/TopBar';
import Button from '@/components/ui/Button/Button';
import BottomSheet from '@/components/ui/BottomSheet/BottomSheet';
import Symbol from '@/components/ui/Symbol/Symbol';
import { scrollContentToTop } from '@/lib/scrollToTop';
import {
  initializeSubscription,
  confirmSubscriptionPayment,
  startFreeTrial,
  confirmFreeTrial,
  cancelSubscriptionAction,
  downgradeBusinessToProAction,
  pauseSubscriptionAction,
  resumeSubscriptionAction,
  getPaymentCardManageLinkAction,
} from '@/app/actions/payments';
import {
  BESPOKE_PLANS,
  BUSINESS_MONTHLY_PRICE_NGN,
  BUSINESS_YEARLY_PRICE_NGN,
  PREMIUM_MONTHLY_PRICE_NGN,
  PREMIUM_YEARLY_PRICE_NGN,
  PRO_MAX_STAFF_SEATS,
  TRIAL_VERIFICATION_AMOUNT_NGN,
  PLAN_TIERS,
  getEffectivePlanLevel,
  isDowngradeToProScheduled,
  type PaidTierLevel,
  type PlanTierType,
} from '@/lib/subscription';
import { ROUTES } from '@/lib/routes';
import { isCapacitorNative } from '@/lib/nativeShell';
import { useAuth } from '@/contexts/AuthContext';
import { getStaffDisplayRole } from '@/lib/types';
import PermissionDenied from '@/components/ui/PermissionDenied/PermissionDenied';
import styles from './page.module.css';

export default function BillingSettingsPage() {
  const { user, isOwner, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { currentShop, shops, orders, staffMembers, refreshShop } = useData();
  const billingShop = useMemo(
    () => (shops ?? []).find((s) => s.isPrimary) ?? currentShop,
    [shops, currentShop]
  );
  const effectivePlanLevel = getEffectivePlanLevel(billingShop);
  const bespokeProPlan = BESPOKE_PLANS.find((p) => p.level === 'pro')!;
  const bespokeBusinessPlan = BESPOKE_PLANS.find((p) => p.level === 'business')!;
  const bespokeFreePlan = BESPOKE_PLANS.find((p) => p.level === 'free')!;
  const { showToast } = useToast();
  const isDesktop = useIsDesktop();

  const [upgrading, setUpgrading] = useState(false);
  const [downgradeOpen, setDowngradeOpen] = useState(false);
  const [downgrading, setDowngrading] = useState(false);
  const [isConfirmingPayment, setIsConfirmingPayment] = useState(false);
  const [billingInterval, setBillingInterval] = useState<'monthly' | 'yearly'>('monthly');
  const [cancelling, setCancelling] = useState(false);
  const [isNativeApp, setIsNativeApp] = useState(false);

  useEffect(() => {
    setIsNativeApp(isCapacitorNative());
  }, []);
  const [cancelStep, setCancelStep] = useState<'plans' | 'why-stay' | 'why-leave' | 'pause'>('plans');
  const [cancelReason, setCancelReason] = useState<string | null>(null);

  const [pausing, setPausing] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [updatingCard, setUpdatingCard] = useState(false);
  const [pauseMonths, setPauseMonths] = useState<1 | 2 | 3>(2);
  const [pauseReason, setPauseReason] = useState<string>('Seasonal lull after holidays');

  useEffect(() => {
    scrollContentToTop();
  }, [cancelStep]);

  // See original comment in settings/page.tsx (now removed from there): a
  // bfcache restore after a Paystack redirect can resurrect this page with
  // upgrading still true from before the user ever left.
  useEffect(() => {
    const handlePageShow = () => setUpgrading(false);
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  const ordersThisMonth = useMemo(() => {
    const start = new Date();
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
    return orders.filter((o) => new Date(o.createdAt) >= start).length;
  }, [orders]);

  const activeStaffCount = staffMembers.filter((s) => s.active !== false).length;

  const currentMode = (currentShop?.businessMode || 'bespoke') as PlanTierType;
  const [selectedPlanTab, setSelectedPlanTab] = useState<PlanTierType>(currentMode);

  useEffect(() => {
    if (currentShop?.businessMode) {
      setSelectedPlanTab(currentShop.businessMode as PlanTierType);
    }
  }, [currentShop?.businessMode]);

  const [nowMs] = useState(() => Date.now());
  const graceDaysLeft = billingShop?.graceExpiresAt
    ? Math.max(1, Math.ceil((new Date(billingShop.graceExpiresAt).getTime() - nowMs) / (24 * 60 * 60 * 1000)))
    : null;
  const trialDaysLeft = billingShop?.trialEndsAt
    ? Math.max(1, Math.ceil((new Date(billingShop.trialEndsAt).getTime() - nowMs) / (24 * 60 * 60 * 1000)))
    : null;
  const trialEligible = billingShop?.subscriptionStatus === 'free' && !billingShop?.trialUsedAt;
  const downgradeScheduled = isDowngradeToProScheduled(billingShop?.subscriptionPlan);
  const downgradeDateLabel =
    downgradeScheduled && billingShop?.currentPeriodEnd
      ? new Date(billingShop.currentPeriodEnd).toLocaleDateString('en-NG', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
      : null;

  useEffect(() => {
    if (authLoading) return;
    const isPaymentSuccess = searchParams.get('payment') === 'success';
    const isTrialSuccess = searchParams.get('trial') === 'success';
    if (!isPaymentSuccess && !isTrialSuccess) return;

    const reference = searchParams.get('reference') || searchParams.get('trxref');
    if (!reference) return;

    const flagKey = isTrialSuccess ? `trial-confirmed-${reference}` : `payment-confirmed-${reference}`;
    if (sessionStorage.getItem(flagKey)) return;

    setIsConfirmingPayment(true);

    const promise = isTrialSuccess
      ? confirmFreeTrial(reference)
      : confirmSubscriptionPayment(reference);

    promise
      .then((res) => {
        if (res && ('error' in res && res.error || res.success === false)) {
          sessionStorage.removeItem(flagKey);
          showToast(
            res.error || 'Could not confirm your subscription. Please refresh to check your status.',
            'error'
          );
          refreshShop();
          return;
        }
        sessionStorage.setItem(flagKey, '1');
        showToast(
          isTrialSuccess ? 'Your free 30-day trial has started!' : "Payment successful — you're now on Premium",
          'success'
        );
        refreshShop();
        router.refresh();
      })
      .catch((err) => {
        console.error('Subscription/trial confirmation error:', err);
        sessionStorage.removeItem(flagKey);
        const errMsg = err instanceof Error ? err.message : 'Could not confirm your subscription right now.';
        showToast(errMsg, 'error');
        refreshShop();
      })
      .finally(() => {
        setIsConfirmingPayment(false);
        router.replace(ROUTES.settingsBilling);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, authLoading]);

  const activeNonOwnerStaffCount = staffMembers.filter(
    (s) => s.role !== 'OrgAdmin' && s.active !== false
  ).length;
  const excessStaffForPro = Math.max(0, activeNonOwnerStaffCount - PRO_MAX_STAFF_SEATS);

  const handleConfirmDowngradeToPro = async () => {
    setDowngrading(true);
    try {
      const result = await downgradeBusinessToProAction(billingInterval);
      if ('error' in result) {
        showToast(result.error, 'error');
        return;
      }
      setDowngradeOpen(false);
      if (result.mode === 'needs_checkout') {
        showToast('Business auto-renewal stopped. Complete Pro checkout to switch plans.', 'info');
        handleUpgrade(billingInterval, 'pro');
        return;
      }
      if (result.mode === 'scheduled' && result.effectiveAt) {
        const until = new Date(result.effectiveAt).toLocaleDateString('en-NG', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        });
        showToast(
          `Switch to Pro scheduled — Business stays active through ${until}, then renews on Pro.`,
          'success'
        );
      } else {
        showToast('Your workshop has switched to Bespoke Pro.', 'success');
      }
      refreshShop();
      router.refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not switch to Pro right now', 'error');
    } finally {
      setDowngrading(false);
    }
  };

  const upgradeSource = searchParams.get('from') || 'billing_page';

  const handleUpgrade = (
    interval: 'monthly' | 'yearly' = 'monthly',
    tierLevel: PaidTierLevel = 'pro'
  ) => {
    if (notifyIfOffline(showToast, 'Plan upgrades & Paystack checkout')) return;
    setUpgrading(true);
    initializeSubscription(interval, '/settings/billing?payment=success', tierLevel, upgradeSource)
      .then((res) => {
        if (res.error || !res.authorizationUrl) {
          showToast(res.error || 'Upgrade failed', 'error');
          setUpgrading(false);
          return;
        }
        window.location.href = res.authorizationUrl;
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Upgrade failed', 'error');
        setUpgrading(false);
      });
  };

  const handleStartTrial = (interval: 'monthly' | 'yearly' = 'monthly') => {
    if (notifyIfOffline(showToast, 'Starting your 30-day Pro trial')) return;
    setUpgrading(true);
    startFreeTrial(interval, '/settings/billing?trial=success', upgradeSource)
      .then((res) => {
        if (res.error || !res.authorizationUrl) {
          showToast(res.error || 'Could not start trial', 'error');
          setUpgrading(false);
          return;
        }
        window.location.href = res.authorizationUrl;
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Could not start trial', 'error');
        setUpgrading(false);
      });
  };

  const handleUpdatePaymentCard = async () => {
    if (notifyIfOffline(showToast, 'Updating your payment card')) return;
    setUpdatingCard(true);
    try {
      const res = await getPaymentCardManageLinkAction();
      if ('success' in res && res.manageUrl) {
        window.location.href = res.manageUrl;
        return;
      }
      if ('needsCheckout' in res) {
        handleUpgrade(billingInterval, effectivePlanLevel === 'business' ? 'business' : 'pro');
        return;
      }
      showToast(('error' in res && res.error) || 'Could not open card update right now.', 'error');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update card right now.', 'error');
    } finally {
      setUpdatingCard(false);
    }
  };

  const openCancelFlow = () => {
    setCancelStep('why-stay');
    setCancelReason(null);
  };

  const handleConfirmCancel = async () => {
    setCancelling(true);
    try {
      const result = await cancelSubscriptionAction();
      if ('error' in result) {
        showToast(result.error, 'error');
        return;
      }
      const until = result.accessUntil ? new Date(result.accessUntil).toLocaleDateString('en-NG', { month: 'long', day: 'numeric' }) : null;
      showToast(
        until ? `Subscription canceled — Premium stays active until ${until}` : 'Subscription canceled',
        'success'
      );
      setCancelStep('plans');
      refreshShop();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not cancel — please try again', 'error');
    } finally {
      setCancelling(false);
    }
  };

  const openPauseFlow = () => {
    if (billingShop?.subscriptionStatus !== 'active') {
      showToast('Subscription pause is only available on an active paid subscription.', 'info');
      return;
    }
    setCancelStep('pause');
  };

  const handleConfirmPause = async () => {
    setPausing(true);
    try {
      const result = await pauseSubscriptionAction(pauseMonths, pauseReason);
      if ('error' in result) {
        showToast(result.error, 'error');
        return;
      }
      const resumeDate = new Date(result.pauseEndsAt).toLocaleDateString('en-NG', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });
      showToast(`Subscription paused for ${pauseMonths} month(s) until ${resumeDate}. Your lookbook pictures are safe!`, 'success');
      setCancelStep('plans');
      refreshShop();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not pause subscription', 'error');
    } finally {
      setPausing(false);
    }
  };

  const handleResumeSubscription = async () => {
    setResuming(true);
    try {
      const result = await resumeSubscriptionAction();
      if ('error' in result) {
        showToast(result.error, 'error');
        return;
      }
      if ('needsCheckout' in result) {
        showToast('Please confirm your payment method to reactivate your plan.', 'info');
        handleUpgrade(billingInterval);
        return;
      }
      showToast('Welcome back! Your subscription has resumed successfully.', 'success');
      refreshShop();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not resume subscription', 'error');
    } finally {
      setResuming(false);
    }
  };

  // Role Gate: Inclusive Permission Screen for Authorized Workshop Staff
  if (user && !isOwner) {
    return (
      <PageLayout
        width="narrow"
        header={
          <TopBar
            title="Billing & Subscription"
            showBack={!isDesktop}
            onBack={() => router.push(ROUTES.settings)}
          />
        }
      >
        <PermissionDenied
          requiredRole="owner"
          shopName={currentShop?.name}
          currentRoleTitle={getStaffDisplayRole(user)}
        />
      </PageLayout>
    );
  }

  // Store Policy Compliance: inside the Play Store / App Store native shell,
  // display current subscription status without in-app third-party checkout buttons.
  if (isNativeApp) {
    const planLabel =
      effectivePlanLevel === 'business'
        ? 'Bespoke Business'
        : effectivePlanLevel === 'pro'
          ? 'Bespoke Pro'
          : 'Free Plan';
    return (
      <PageLayout
        width="narrow"
        header={
          <TopBar
            title="Billing & Subscription"
            showBack={!isDesktop}
            onBack={() => router.push(ROUTES.settings)}
          />
        }
      >
        <div
          data-testid="native-billing-notice"
          style={{
            padding: '24px 20px',
            borderRadius: '16px',
            border: '1px solid var(--sf-border-light)',
            background: 'var(--sf-bg-surface)',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Symbol name="verified" size={20} />
            <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>
              Current Plan: {planLabel}
            </h2>
          </div>
          <p style={{ margin: 0, fontSize: '0.9rem', lineHeight: 1.5, color: 'var(--sf-text-secondary)' }}>
            Your workshop subscription is synced automatically with your MyStitchBook account. To manage your plan, invoices, or billing preferences, sign in on the web at{' '}
            <strong>mystitchbooks.com</strong>.
          </p>
        </div>
      </PageLayout>
    );
  }

  return (
    <PageLayout
      width={isDesktop ? 'full' : 'narrow'}
      header={
        !isDesktop ? (
          <TopBar
            title="Billing & Subscription"
            showBack
            onBack={() => router.push(ROUTES.settings)}
          />
        ) : undefined
      }
    >
      {isDesktop && (
        <header className={styles.desktopHeader}>
          <div className={styles.desktopHeaderLeft}>
            <div className={styles.desktopTitleRow}>
              <h1 className={styles.desktopTitle}>Billing &amp; Subscription</h1>
              <span className={styles.desktopPlanPill}>
                {effectivePlanLevel === 'business'
                  ? 'Bespoke Business'
                  : effectivePlanLevel === 'pro'
                    ? billingShop?.subscriptionStatus === 'trialing'
                      ? 'Bespoke Pro · Trial'
                      : 'Bespoke Pro'
                    : 'Free Starter'}
              </span>
            </div>
            <p className={styles.desktopSubtitle}>
              Compare plans, switch billing intervals, and manage your workshop subscription.
            </p>
          </div>
        </header>
      )}
      {cancelStep === 'plans' && (
        <>
          {isConfirmingPayment && (
            <div className={styles.graceBanner} style={{ borderColor: 'var(--sf-color-primary, #047857)', background: 'rgba(4, 120, 87, 0.08)', color: 'var(--sf-color-primary, #047857)', marginBottom: '16px' }}>
              <Symbol name="sync" size={16} />
              <span>Verifying and activating your workshop subscription with Paystack... Please hold on.</span>
            </div>
          )}

          {billingShop?.subscriptionStatus === 'paused' && (
            <div className={styles.pauseBanner}>
              <div className={styles.pauseBannerHeader}>
                <div className={styles.pauseBannerTitle}>
                  <Symbol name="pause_circle" size={20} />
                  <span>Subscription Paused</span>
                </div>
                <span className={styles.pauseBadge}>
                  {billingShop.subscriptionPauseMonths || 2} {billingShop.subscriptionPauseMonths === 1 ? 'Month' : 'Months'}
                </span>
              </div>
              <p className={styles.pauseBannerBody}>
                Your workshop subscription is currently paused. Your catalogue pictures and customer albums are <strong>100% preserved and protected</strong> from being cleared.
                {billingShop.currentPeriodEnd && new Date(billingShop.currentPeriodEnd).getTime() > nowMs && (
                  <> You keep full Pro access through <strong>{new Date(billingShop.currentPeriodEnd).toLocaleDateString('en-NG', { month: 'long', day: 'numeric', year: 'numeric' })}</strong>.</>
                )}
                {billingShop.subscriptionPauseEndsAt && (
                  <> Scheduled to resume on <strong>{new Date(billingShop.subscriptionPauseEndsAt).toLocaleDateString('en-NG', { month: 'long', day: 'numeric', year: 'numeric' })}</strong>.</>
                )}
              </p>
              <Button variant="primary" loading={resuming} onClick={handleResumeSubscription}>
                <Symbol name="play_arrow" size={16} /> Resume Subscription Now
              </Button>
            </div>
          )}

          {downgradeScheduled && effectivePlanLevel === 'business' && (
            <div className={styles.graceBanner} data-testid="scheduled-downgrade-banner">
              <Symbol name="event_available" size={16} />
              <span>
                Your switch to Bespoke Pro is scheduled{downgradeDateLabel ? ` for ${downgradeDateLabel}` : ' for your next billing date'}. You keep full Business features until then.
              </span>
            </div>
          )}

          <div className={styles.intervalToggle} role="tablist" aria-label="Billing interval">
            <button
              type="button"
              role="tab"
              aria-selected={billingInterval === 'monthly'}
              className={`${styles.intervalOption} ${billingInterval === 'monthly' ? styles.intervalOptionActive : ''}`}
              onClick={() => setBillingInterval('monthly')}
            >
              Monthly
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={billingInterval === 'yearly'}
              className={`${styles.intervalOption} ${billingInterval === 'yearly' ? styles.intervalOptionActive : ''}`}
              onClick={() => setBillingInterval('yearly')}
            >
              Yearly
              <span className={styles.savingsBadge}>Save 2 months</span>
            </button>
          </div>

          {billingShop?.subscriptionStatus === 'past_due' && graceDaysLeft !== null && (
            <div className={styles.graceBanner}>
              <Symbol name="warning" size={16} />
              <span>
                {graceDaysLeft} day(s) left to update payment before you&apos;re moved to the Free plan. Your data stays safe either way.
              </span>
            </div>
          )}

          {billingShop?.subscriptionStatus === 'trialing' && trialDaysLeft !== null && (
            <div className={styles.graceBanner}>
              <Symbol name="workspace_premium" size={16} />
              <span>
                {trialDaysLeft} day(s) left in your free trial. Your card will be charged automatically when it ends — cancel anytime before then to avoid that.
              </span>
            </div>
          )}

          {/* Plan Category Switcher: Bespoke vs RTW vs Hybrid (Commented out: defaulting to Bespoke) */}
          {/* <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', overflowX: 'auto', paddingBottom: '4px' }}>
            {(['bespoke', 'rtw', 'hybrid'] as PlanTierType[]).map((tierKey) => {
              const tier = PLAN_TIERS[tierKey];
              const isSelected = selectedPlanTab === tierKey;
              return (
                <button
                  key={tierKey}
                  type="button"
                  onClick={() => setSelectedPlanTab(tierKey)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 'var(--sf-radius-full, 999px)',
                    border: isSelected ? '1px solid var(--sf-color-primary, #047857)' : '1px solid var(--sf-border-light, #e5e7eb)',
                    background: isSelected ? 'var(--sf-color-primary, #047857)' : 'var(--sf-bg-surface, #ffffff)',
                    color: isSelected ? '#ffffff' : 'var(--sf-text-secondary, #4b5563)',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {tier.name}
                </button>
              );
            })}
          </div> */}

          <div className={styles.plansGrid}>
            {/* Bespoke Pro Plan Card (₦2,699/mo — Up to 3 staff + Owner) */}
            <div className={`${styles.planCard} ${effectivePlanLevel !== 'business' ? styles.planCardHighlight : ''}`} data-testid="plan-card-pro">
              <div className={styles.planCardHeader}>
                <div>
                  <span className={styles.planName}>Bespoke {bespokeProPlan.name}</span>
                  <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--sf-text-secondary)' }}>
                    {bespokeProPlan.tagline}
                  </p>
                </div>
                <span className={styles.planBadge}>{bespokeProPlan.staffLimitLabel}</span>
              </div>

              {billingInterval === 'monthly' ? (
                <span className={styles.planPrice}>
                  ₦{PREMIUM_MONTHLY_PRICE_NGN.toLocaleString()}
                  <span className={styles.planPriceUnit}>/month</span>
                </span>
              ) : (
                <span className={styles.planPrice}>
                  ₦{PREMIUM_YEARLY_PRICE_NGN.toLocaleString()}
                  <span className={styles.planPriceUnit}>/year</span>
                </span>
              )}
              {billingInterval === 'yearly' && (
                <span className={styles.priceSubtext}>
                  Pay for 10 months, get 12 — vs. ₦{(PREMIUM_MONTHLY_PRICE_NGN * 12).toLocaleString()}/year billed monthly.
                </span>
              )}

              <ul className={styles.planFeatures}>
                {bespokeProPlan.features.map((feat, idx) => (
                  <li key={idx}><strong>{feat}</strong></li>
                ))}
              </ul>
              {effectivePlanLevel === 'pro' ? (
                <div className={styles.currentPlanBadge}>
                  <Symbol name="check" size={18} /> {billingShop?.subscriptionStatus === 'trialing' ? 'Free Trial Active' : 'Current Plan'}
                </div>
              ) : effectivePlanLevel === 'business' ? (
                downgradeScheduled ? (
                  <div className={styles.currentPlanBadge}>
                    <Symbol name="schedule" size={18} />{' '}
                    {downgradeDateLabel ? `Scheduled for ${downgradeDateLabel}` : 'Switch to Pro Scheduled'}
                  </div>
                ) : (
                  <Button
                    variant="secondary"
                    onClick={() => setDowngradeOpen(true)}
                    fullWidth
                  >
                    {billingInterval === 'monthly'
                      ? `Switch to Pro — ₦${PREMIUM_MONTHLY_PRICE_NGN.toLocaleString()}/mo`
                      : `Switch to Pro — ₦${PREMIUM_YEARLY_PRICE_NGN.toLocaleString()}/yr`}
                  </Button>
                )
              ) : trialEligible ? (
                <Button variant="primary" loading={upgrading} onClick={() => handleStartTrial(billingInterval)} fullWidth>
                  Try Pro free for 30 days
                </Button>
              ) : (
                <Button variant="primary" loading={upgrading} onClick={() => handleUpgrade(billingInterval, 'pro')} fullWidth>
                  {billingInterval === 'monthly'
                    ? `Upgrade to Pro — ₦${PREMIUM_MONTHLY_PRICE_NGN.toLocaleString()}/mo`
                    : `Upgrade to Pro — ₦${PREMIUM_YEARLY_PRICE_NGN.toLocaleString()}/yr`}
                </Button>
              )}
              {trialEligible && effectivePlanLevel === 'free' && (
                <p className={styles.priceSubtext}>
                  We place a small ₦{TRIAL_VERIFICATION_AMOUNT_NGN} card-verification charge, refunded within a few business days — it&apos;s not a fee. Free for 30 days, then ₦{(billingInterval === 'monthly' ? PREMIUM_MONTHLY_PRICE_NGN : PREMIUM_YEARLY_PRICE_NGN).toLocaleString()}/{billingInterval === 'monthly' ? 'month' : 'year'} unless you cancel anytime right from this page.
                </p>
              )}
            </div>

            {/* Bespoke Business Plan Card (₦5,000/mo — Unlimited staff, Payroll, Audit Log, Multi-Branch) */}
            <div className={`${styles.planCard} ${effectivePlanLevel === 'business' ? styles.planCardHighlight : ''}`} data-testid="plan-card-business">
              <div className={styles.planCardHeader}>
                <div>
                  <span className={styles.planName}>Bespoke {bespokeBusinessPlan.name}</span>
                  <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--sf-text-secondary)' }}>
                    {bespokeBusinessPlan.tagline}
                  </p>
                </div>
                <span className={styles.planBadge}>{bespokeBusinessPlan.staffLimitLabel}</span>
              </div>

              {billingInterval === 'monthly' ? (
                <span className={styles.planPrice}>
                  ₦{BUSINESS_MONTHLY_PRICE_NGN.toLocaleString()}
                  <span className={styles.planPriceUnit}>/month</span>
                </span>
              ) : (
                <span className={styles.planPrice}>
                  ₦{BUSINESS_YEARLY_PRICE_NGN.toLocaleString()}
                  <span className={styles.planPriceUnit}>/year</span>
                </span>
              )}
              {billingInterval === 'yearly' && (
                <span className={styles.priceSubtext}>
                  Pay for 10 months, get 12 — vs. ₦{(BUSINESS_MONTHLY_PRICE_NGN * 12).toLocaleString()}/year billed monthly.
                </span>
              )}

              <ul className={styles.planFeatures}>
                {bespokeBusinessPlan.features.map((feat, idx) => (
                  <li key={idx}><strong>{feat}</strong></li>
                ))}
              </ul>
              {effectivePlanLevel === 'business' ? (
                <div className={styles.currentPlanBadge}>
                  <Symbol name="check" size={18} /> Current Plan
                </div>
              ) : (
                <Button variant="primary" loading={upgrading} onClick={() => handleUpgrade(billingInterval, 'business')} fullWidth>
                  {billingInterval === 'monthly'
                    ? `Upgrade to Business — ₦${BUSINESS_MONTHLY_PRICE_NGN.toLocaleString()}/mo`
                    : `Upgrade to Business — ₦${BUSINESS_YEARLY_PRICE_NGN.toLocaleString()}/yr`}
                </Button>
              )}
            </div>

            {/* Free Starter Plan Card */}
            <div className={styles.planCard} data-testid="plan-card-free">
              <div className={styles.planCardHeader}>
                <div>
                  <span className={styles.planName}>{bespokeFreePlan.name}</span>
                  <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--sf-text-secondary)' }}>
                    {bespokeFreePlan.tagline}
                  </p>
                </div>
                <span className={styles.planPrice}>₦0</span>
              </div>
              <ul className={styles.planFeatures}>
                {bespokeFreePlan.features.map((feat, idx) => (
                  <li key={idx}>{feat}</li>
                ))}
                <li className={styles.planFeatureMuted}>&quot;Powered by MyStitchBook&quot; badge shown</li>
                <li className={styles.planFeatureMuted}>{bespokeFreePlan.staffLimitLabel}</li>
              </ul>
              {effectivePlanLevel === 'free' && (
                <div className={styles.currentPlanBadge}>
                  <Symbol name="check" size={18} /> Current Plan
                </div>
              )}
            </div>
          </div>

          <p className={styles.hintText}>
            Cancel anytime. If a renewal payment fails, you keep Premium features for a 3-day grace period with reminders before reverting to Free — your data is never locked either way.
          </p>

          {(billingShop?.subscriptionStatus === 'active' || billingShop?.subscriptionStatus === 'past_due') && (
            <div className={styles.subActionsRow}>
              <button
                type="button"
                className={styles.pausePlanBtn}
                disabled={updatingCard}
                onClick={handleUpdatePaymentCard}
              >
                <Symbol name="credit_card" size={15} /> {updatingCard ? 'Opening card manager...' : 'Update payment card'}
              </button>
              {billingShop?.subscriptionStatus === 'active' && (
                <button type="button" className={styles.pausePlanBtn} onClick={openPauseFlow}>
                  <Symbol name="pause_circle" size={15} /> Pause subscription (1–3 mo)
                </button>
              )}
              <button type="button" className={styles.cancelPlanLink} onClick={openCancelFlow}>
                Cancel subscription
              </button>
            </div>
          )}

          {billingShop?.subscriptionStatus === 'trialing' && (
            <button type="button" className={styles.cancelPlanLink} onClick={openCancelFlow}>
              Cancel trial
            </button>
          )}
        </>
      )}

      {cancelStep === 'why-stay' && (
        <>
          {billingShop?.subscriptionStatus === 'active' && (
            <div style={{ padding: '14px', background: 'rgba(67, 56, 202, 0.06)', borderRadius: '12px', border: '1px solid rgba(67, 56, 202, 0.2)', marginBottom: '16px' }}>
              <strong style={{ display: 'block', fontSize: '13px', color: 'var(--sf-brand-indigo, #4338CA)', marginBottom: '4px' }}>
                Taking an off-season breath?
              </strong>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--sf-text-secondary)', lineHeight: 1.4 }}>
                Pause your subscription for 1 to 3 months instead of canceling. You pay ₦0, and all your lookbook photos and client catalogues remain 100% safe.
              </p>
            </div>
          )}

          <p className={styles.hintText}>
            Here&apos;s what moving to Free changes for {currentShop?.name || 'your workshop'}:
          </p>
          <ul className={styles.planFeatures}>
            <li>
              <strong>{ordersThisMonth}</strong> order{ordersThisMonth === 1 ? '' : 's'} created this month — Free caps new orders at 15/month
            </li>
            {activeStaffCount > 0 && (
              <li>
                <strong>{activeStaffCount}</strong> staff account{activeStaffCount === 1 ? '' : 's'} will lose access
              </li>
            )}
            <li>
              <strong>Lookbook &amp; Style Catalogues:</strong> Inactive catalogue pictures are preserved during active pauses (up to 3 months), but are cleared from server storage if your account stays on Free after 3 months.
            </li>
            <li>Analytics &amp; insights go away</li>
            <li>The &quot;Powered by MyStitchBook&quot; badge returns to your public pages</li>
          </ul>
          <p className={styles.hintText}>
            None of this happens right away — you keep Premium until your current billing period ends, and your data is never deleted or locked either way.
          </p>
          <div className={styles.cancelActions}>
            {billingShop?.subscriptionStatus === 'active' && (
              <Button variant="primary" fullWidth onClick={openPauseFlow}>
                <Symbol name="pause_circle" size={16} /> Pause Subscription Instead (1–3 Months)
              </Button>
            )}
            <Button variant={billingShop?.subscriptionStatus === 'active' ? 'secondary' : 'primary'} fullWidth onClick={() => setCancelStep('plans')}>
              Never mind, keep my {billingShop?.subscriptionStatus === 'trialing' ? 'trial' : 'plan'}
            </Button>
            <Button variant="ghost" fullWidth onClick={() => setCancelStep('why-leave')}>
              Continue to cancel {billingShop?.subscriptionStatus === 'trialing' ? 'trial' : 'subscription'}
            </Button>
          </div>
        </>
      )}

      {cancelStep === 'pause' && (
        <>
          <div style={{ textAlign: 'center', marginBottom: '1.25rem' }}>
            <h3 style={{ margin: '0 0 6px', fontSize: '18px', fontWeight: 700 }}>Pause Your Subscription</h3>
            <p className={styles.hintText} style={{ margin: 0 }}>
              Taking an off-season breath? Freeze your billing without losing your hard-earned lookbook pictures.
            </p>
          </div>

          <div className={styles.pauseDurationGrid}>
            {[1, 2, 3].map((m) => (
              <div
                key={m}
                className={`${styles.pauseDurationCard} ${pauseMonths === m ? styles.pauseDurationCardActive : ''}`}
                onClick={() => setPauseMonths(m as 1 | 2 | 3)}
              >
                <span className={styles.pauseDurationMonths}>{m} {m === 1 ? 'Month' : 'Months'}</span>
                <span className={styles.pauseDurationLabel}>
                  {m === 1 ? 'Quick break' : m === 2 ? 'Post-holiday' : 'Maximum lull'}
                </span>
              </div>
            ))}
          </div>

          <div className={styles.pauseHighlights}>
            <div className={styles.pauseHighlightItem}>
              <Symbol name="shield" size={16} style={{ color: 'var(--sf-success)' }} />
              <span><strong>100% Photo Safety:</strong> Your catalogue pictures are never deleted during pause.</span>
            </div>
            <div className={styles.pauseHighlightItem}>
              <Symbol name="credit_card_off" size={16} style={{ color: 'var(--sf-brand-indigo, #4338CA)' }} />
              <span><strong>₦0 Billed:</strong> No card charges during your selected pause period.</span>
            </div>
            <div className={styles.pauseHighlightItem}>
              <Symbol name="restart_alt" size={16} style={{ color: 'var(--sf-text-secondary)' }} />
              <span><strong>1-Tap Resume:</strong> Unpause anytime in 1 tap whenever new client orders arrive.</span>
            </div>
          </div>

          <p className={styles.hintText} style={{ marginBottom: '8px' }}>Reason for pause (optional):</p>
          <div className={styles.cancelReasonList}>
            {[
              'Seasonal lull after holidays',
              'Workshop renovation or travel',
              'Low customer fabric intake',
              'Other',
            ].map((r) => (
              <button
                key={r}
                type="button"
                className={`${styles.cancelReasonOption} ${pauseReason === r ? styles.cancelReasonOptionActive : ''}`}
                onClick={() => setPauseReason(r)}
              >
                {r}
              </button>
            ))}
          </div>

          <div className={styles.cancelActions}>
            <Button variant="primary" fullWidth loading={pausing} onClick={handleConfirmPause}>
              Confirm {pauseMonths}-Month Pause
            </Button>
            <Button variant="secondary" fullWidth onClick={() => setCancelStep('plans')}>
              Cancel &amp; Keep Plan Active
            </Button>
          </div>
        </>
      )}

      {cancelStep === 'why-leave' && (
        <>
          <p className={styles.hintText}>Optional, but it genuinely helps us fix what&apos;s not working:</p>
          <div className={styles.cancelReasonList}>
            {[
              'Too expensive',
              'Not using it enough',
              'Missing a feature I need',
              'Switching to another tool',
              'Something isn\'t working right',
              'Other',
            ].map((reason) => (
              <button
                key={reason}
                type="button"
                className={`${styles.cancelReasonOption} ${cancelReason === reason ? styles.cancelReasonOptionActive : ''}`}
                onClick={() => setCancelReason(reason)}
              >
                {reason}
              </button>
            ))}
          </div>
          <div className={styles.cancelActions}>
            <Button variant="secondary" fullWidth onClick={() => setCancelStep('plans')}>Never mind, keep my plan</Button>
            <Button variant="danger" fullWidth loading={cancelling} onClick={handleConfirmCancel}>Cancel Subscription</Button>
          </div>
        </>
      )}

      <BottomSheet
        isOpen={downgradeOpen}
        onClose={() => !downgrading && setDowngradeOpen(false)}
        title="Switch from Business to Pro"
        variant="modal"
      >
        <div className={styles.downgradeBody} data-testid="downgrade-to-pro-modal">
          {excessStaffForPro > 0 ? (
            <>
              <div className={styles.downgradeAlertBox}>
                <span className={styles.downgradeAlertIcon}>
                  <Symbol name="group" size={20} />
                </span>
                <span>
                  You currently have <strong>{activeNonOwnerStaffCount} active staff</strong>. Bespoke Pro supports up to{' '}
                  <strong>{PRO_MAX_STAFF_SEATS} staff (+ Owner)</strong>. Please deactivate{' '}
                  <strong>{excessStaffForPro} staff member{excessStaffForPro === 1 ? '' : 's'}</strong> before switching to Pro so nobody is locked out unexpectedly.
                </span>
              </div>
              <div className={styles.downgradeActions}>
                <Button
                  variant="primary"
                  fullWidth
                  onClick={() => {
                    setDowngradeOpen(false);
                    router.push(ROUTES.settingsStaff);
                  }}
                >
                  Manage Staff
                </Button>
                <Button variant="secondary" fullWidth onClick={() => setDowngradeOpen(false)}>
                  Keep Business Plan
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className={styles.downgradeSummaryBox}>
                <p className={styles.downgradeSummaryHeading}>What happens when you switch</p>
                <ul className={styles.downgradeList}>
                  <li className={styles.downgradeListItem}>
                    <span className={styles.downgradeListIcon}>
                      <Symbol name="event_available" size={16} />
                    </span>
                    <span>
                      Your Business plan stays active through the end of your current paid period with no double billing, then renews on Pro at{' '}
                      <strong>
                        {billingInterval === 'monthly'
                          ? `₦${PREMIUM_MONTHLY_PRICE_NGN.toLocaleString()}/month`
                          : `₦${PREMIUM_YEARLY_PRICE_NGN.toLocaleString()}/year`}
                      </strong>.
                    </span>
                  </li>
                  <li className={styles.downgradeListItem}>
                    <span className={styles.downgradeListIcon}>
                      <Symbol name="manage_accounts" size={16} />
                    </span>
                    <span>
                      Pro supports up to {PRO_MAX_STAFF_SEATS} staff (+ Owner). Any Branch Manager or Accountant roles revert to standard Workshop Staff access.
                    </span>
                  </li>
                  <li className={styles.downgradeListItem}>
                    <span className={styles.downgradeListIcon}>
                      <Symbol name="verified_user" size={16} />
                    </span>
                    <span>
                      Piece-rate payroll, Anti-Theft Activity Log, and adding new branches pause on Pro. All existing customers, orders, branches, and history stay 100% safe.
                    </span>
                  </li>
                </ul>
              </div>
              <div className={styles.downgradeActions}>
                <Button
                  variant="primary"
                  fullWidth
                  loading={downgrading}
                  onClick={handleConfirmDowngradeToPro}
                >
                  Confirm Switch to Pro
                </Button>
                <Button
                  variant="secondary"
                  fullWidth
                  disabled={downgrading}
                  onClick={() => setDowngradeOpen(false)}
                >
                  Keep Business Plan
                </Button>
              </div>
            </>
          )}
        </div>
      </BottomSheet>
    </PageLayout>
  );
}
