'use client';

import { useState, useTransition } from 'react';
import { useToast } from '@/contexts/ToastContext';
import Symbol from '@/components/ui/Symbol/Symbol';
import {
  updateShopBusinessModeAction,
  grantCompedSubscriptionAction,
  revokeSubscriptionAction,
  updateShopStreakAction,
  overrideShopSubscriptionStatusAction,
  updateShopProfileAction,
  resetShopAiQuotaTodayAction,
  sendShopDirectNudgeAction,
  resetMemberPasswordAction,
  toggleWorkshopSuspensionAction,
  toggleShopWhitelistAction,
} from './actions';
import styles from './ShopControlsCard.module.css';

export interface ShopData {
  id: string;
  name: string;
  slug: string | null;
  isPrimary: boolean;
  businessMode: 'bespoke' | 'rtw' | 'hybrid' | null;
  subscriptionStatus: string | null;
  subscriptionPlan: string | null;
  currentPeriodEnd: string | null;
  graceExpiresAt: string | null;
  isWhitelisted?: boolean;
  whitelistedReason?: string | null;
  streakCurrent: number;
  streakBest: number;
  streakFreezes: number;
  xp: number;
  phone?: string | null;
  address?: string | null;
  currency?: string | null;
  dailyCapacity?: number | null;
  vacationMode?: boolean;
  aiCapturesToday?: number;
  aiCapturesMonth?: number;
  createdAt: string | null;
}

interface ShopControlsCardProps {
  orgId: string;
  shop: ShopData;
  ownerEmail?: string | null;
  isWorkshopSuspended?: boolean;
}

type TabType = 'mode' | 'subscription' | 'profile' | 'ai' | 'security' | 'streak';

function formatDate(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-NG', { year: 'numeric', month: 'short', day: 'numeric' });
}

export default function ShopControlsCard({
  orgId,
  shop,
  ownerEmail,
  isWorkshopSuspended = false,
}: ShopControlsCardProps) {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<TabType>('mode');
  const [isPending, startTransition] = useTransition();
  const [banner, setBannerState] = useState<{
    type: 'success' | 'error';
    text: string;
    recoveryLink?: string;
  } | null>(null);
  const setBanner = (
    next: { type: 'success' | 'error'; text: string; recoveryLink?: string } | null
  ) => {
    setBannerState(next);
    if (next) {
      showToast(next.text, next.type);
    }
  };
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  // Custom comp form state
  const [showCustomComp, setShowCustomComp] = useState(false);
  const [compPlan, setCompPlan] = useState('pro');
  const [compDays, setCompDays] = useState(30);
  const [compReason, setCompReason] = useState('VIP Tailor Onboarding');

  // Direct status override state
  const [overrideStatus, setOverrideStatus] = useState<'active' | 'trialing' | 'past_due' | 'paused' | 'free' | 'canceled'>(
    (shop.subscriptionStatus as 'active' | 'trialing' | 'past_due' | 'paused' | 'free' | 'canceled') || 'free'
  );
  const [overridePlan, setOverridePlan] = useState<'free' | 'pro' | 'business'>(
    shop.subscriptionPlan === 'business' ? 'business' : shop.subscriptionPlan === 'pro' ? 'pro' : 'free'
  );
  const [overrideGraceDays, setOverrideGraceDays] = useState(3);

  // Profile & storefront editor state
  const [profileName, setProfileName] = useState(shop.name || '');
  const [profileSlug, setProfileSlug] = useState(shop.slug || '');
  const [profilePhone, setProfilePhone] = useState(shop.phone || '');
  const [profileAddress, setProfileAddress] = useState(shop.address || '');
  const [profileCurrency, setProfileCurrency] = useState(shop.currency || 'NGN');
  const [profileCapacity, setProfileCapacity] = useState<string>(
    shop.dailyCapacity ? String(shop.dailyCapacity) : ''
  );
  const [profileVacation, setProfileVacation] = useState(Boolean(shop.vacationMode));

  // Direct nudge state
  const [nudgeTitle, setNudgeTitle] = useState('Message from MyStitchBook Support');
  const [nudgeMessage, setNudgeMessage] = useState('');

  // Streak adjustment form state
  const [showStreakEdit, setShowStreakEdit] = useState(false);
  const [targetStreak, setTargetStreak] = useState(shop.streakCurrent);
  const [targetBest, setTargetBest] = useState(shop.streakBest);
  const [targetFreezes, setTargetFreezes] = useState(shop.streakFreezes);
  const [bonusXp, setBonusXp] = useState(0);
  const [streakNote, setStreakNote] = useState('');

  const currentMode = shop.businessMode || 'bespoke';
  const isCompedActive = shop.subscriptionStatus === 'active' || shop.subscriptionStatus === 'trialing';
  const isWhitelisted = Boolean(
    shop.isWhitelisted ||
      (shop.subscriptionStatus === 'active' &&
        shop.currentPeriodEnd &&
        new Date(shop.currentPeriodEnd).getUTCFullYear() >= 2090)
  );

  function handleToggleWhitelist(whitelist: boolean, plan: 'pro' | 'business' = 'pro') {
    if (isPending) return;
    if (
      !window.confirm(
        whitelist
          ? `Whitelist "${shop.name}" for free lifetime ${plan.toUpperCase()} access (disabling any active Paystack debit)?`
          : `Remove whitelist from "${shop.name}" and revert to the Free plan?`
      )
    ) {
      return;
    }
    setBanner(null);

    startTransition(async () => {
      const res = await toggleShopWhitelistAction({
        shopId: shop.id,
        orgId,
        whitelist,
        plan,
      });
      setBanner({
        type: res.success ? 'success' : 'error',
        text: res.success
          ? res.message || (whitelist ? 'Workshop whitelisted.' : 'Whitelist removed.')
          : res.error || 'Failed to update whitelist status.',
      });
    });
  }

  function handleModeChange(newMode: 'bespoke' | 'rtw' | 'hybrid') {
    if (newMode === currentMode || isPending) return;
    setBanner(null);

    startTransition(async () => {
      const res = await updateShopBusinessModeAction({
        shopId: shop.id,
        orgId,
        mode: newMode,
      });

      if (res.success) {
        setBanner({ type: 'success', text: res.message || 'Mode updated successfully.' });
      } else {
        setBanner({ type: 'error', text: res.error || 'Failed to update mode.' });
      }
    });
  }

  function handleQuickGrant(days: number, plan: 'pro' | 'business' = 'pro') {
    if (isPending) return;
    setBanner(null);

    startTransition(async () => {
      const res = await grantCompedSubscriptionAction({
        shopId: shop.id,
        orgId,
        plan,
        durationDays: days,
        reason: `Quick grant of ${days} days ${plan.toUpperCase()} access`,
      });

      if (res.success) {
        setBanner({ type: 'success', text: res.message || 'Subscription extended.' });
      } else {
        setBanner({ type: 'error', text: res.error || 'Failed to grant subscription.' });
      }
    });
  }

  function handleStatusOverrideSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isPending) return;
    setBanner(null);

    startTransition(async () => {
      const res = await overrideShopSubscriptionStatusAction({
        shopId: shop.id,
        orgId,
        status: overrideStatus,
        plan: overridePlan,
        graceDays: overrideStatus === 'past_due' ? Number(overrideGraceDays) || 3 : undefined,
        reason: `Admin set status to ${overrideStatus}`,
      });
      setBanner({
        type: res.success ? 'success' : 'error',
        text: res.success ? res.message || 'Status updated.' : res.error || 'Failed to update status.',
      });
    });
  }

  function handleProfileSave(e: React.FormEvent) {
    e.preventDefault();
    if (isPending) return;
    setBanner(null);

    startTransition(async () => {
      const res = await updateShopProfileAction({
        shopId: shop.id,
        orgId,
        name: profileName,
        slug: profileSlug,
        phone: profilePhone,
        address: profileAddress,
        currency: profileCurrency,
        dailyCapacity: profileCapacity.trim() ? Number(profileCapacity) : null,
        vacationMode: profileVacation,
      });
      setBanner({
        type: res.success ? 'success' : 'error',
        text: res.success ? res.message || 'Workshop profile saved.' : res.error || 'Failed to save profile.',
      });
    });
  }

  function handleResetAiQuota() {
    if (isPending) return;
    if (!window.confirm(`Reset today's AI Smart Captures quota for "${shop.name}"?`)) return;
    setBanner(null);

    startTransition(async () => {
      const res = await resetShopAiQuotaTodayAction({
        shopId: shop.id,
        orgId,
        shopName: shop.name,
      });
      setBanner({
        type: res.success ? 'success' : 'error',
        text: res.success ? res.message || 'AI quota reset.' : res.error || 'Failed to reset AI quota.',
      });
    });
  }

  function handleSendNudge(e: React.FormEvent) {
    e.preventDefault();
    if (isPending || !nudgeMessage.trim()) return;
    setBanner(null);

    startTransition(async () => {
      const res = await sendShopDirectNudgeAction({
        shopId: shop.id,
        orgId,
        shopName: shop.name,
        title: nudgeTitle,
        message: nudgeMessage,
      });
      if (res.success) {
        setNudgeMessage('');
      }
      setBanner({
        type: res.success ? 'success' : 'error',
        text: res.success ? res.message || 'Notification sent.' : res.error || 'Failed to send notification.',
      });
    });
  }

  function handleOwnerPasswordReset() {
    if (isPending || !ownerEmail) return;
    setBanner(null);
    setCopiedRecovery(false);

    startTransition(async () => {
      const res = await resetMemberPasswordAction({
        orgId,
        shopName: shop.name,
        email: ownerEmail,
      });
      setBanner({
        type: res.success ? 'success' : 'error',
        text: res.success ? res.message || 'Recovery link generated.' : res.error || 'Failed to generate reset link.',
        recoveryLink: res.recoveryLink,
      });
    });
  }

  function handleToggleWorkshopSuspension() {
    if (isPending) return;
    const suspend = !isWorkshopSuspended;
    if (
      !window.confirm(
        suspend
          ? `Suspend "${shop.name}" and sign out all active workshop accounts?`
          : `Reactivate "${shop.name}" and restore member login access?`
      )
    ) {
      return;
    }
    setBanner(null);

    startTransition(async () => {
      const res = await toggleWorkshopSuspensionAction({
        orgId,
        shopName: shop.name,
        suspend,
      });
      setBanner({
        type: res.success ? 'success' : 'error',
        text: res.success ? res.message || 'Suspension state updated.' : res.error || 'Failed to update suspension.',
      });
    });
  }

  function handleCustomCompSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isPending) return;
    setBanner(null);

    startTransition(async () => {
      const res = await grantCompedSubscriptionAction({
        shopId: shop.id,
        orgId,
        plan: compPlan,
        durationDays: Number(compDays) || 30,
        reason: compReason.trim() || 'Custom VIP Grant',
      });

      if (res.success) {
        setBanner({ type: 'success', text: res.message || 'Subscription granted.' });
        setShowCustomComp(false);
      } else {
        setBanner({ type: 'error', text: res.error || 'Failed to grant subscription.' });
      }
    });
  }

  function handleRevertToFree() {
    if (isPending) return;
    const confirm = window.confirm(`Are you sure you want to revert "${shop.name}" back to the Free plan?`);
    if (!confirm) return;

    setBanner(null);
    startTransition(async () => {
      const res = await revokeSubscriptionAction({
        shopId: shop.id,
        orgId,
        reason: 'Admin manual demotion to Free tier',
      });

      if (res.success) {
        setBanner({ type: 'success', text: res.message || 'Reverted to Free tier.' });
      } else {
        setBanner({ type: 'error', text: res.error || 'Failed to revert.' });
      }
    });
  }

  function handleStreakSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isPending) return;
    setBanner(null);

    startTransition(async () => {
      const res = await updateShopStreakAction({
        shopId: shop.id,
        orgId,
        streakCurrent: Number(targetStreak) || 0,
        streakBest: Number(targetBest) || 0,
        streakFreezes: Number(targetFreezes) || 0,
        bonusXp: Number(bonusXp) || 0,
        note: streakNote.trim() || undefined,
      });

      if (res.success) {
        setBanner({ type: 'success', text: res.message || 'Streak updated.' });
        setShowStreakEdit(false);
      } else {
        setBanner({ type: 'error', text: res.error || 'Failed to update streak.' });
      }
    });
  }

  return (
    <div className={styles.card}>
      {/* ── Shop Header ── */}
      <div className={styles.header}>
        <div className={styles.shopInfo}>
          <div className={styles.shopTitleRow}>
            <h3 className={styles.shopName}>{shop.name}</h3>
            {shop.isPrimary && <span className={styles.primaryPill}>Main Branch</span>}
            {shop.slug && <span className={styles.slugChip}>/{shop.slug}</span>}
          </div>
          <span className={styles.shopMeta}>
            Registered {formatDate(shop.createdAt)} · ID: <code>{shop.id.slice(0, 8)}…</code>
          </span>
        </div>

        <div className={styles.badgesRow}>
          <span
            className={`${styles.modeBadge} ${
              currentMode === 'rtw'
                ? styles.modeRtw
                : currentMode === 'hybrid'
                ? styles.modeHybrid
                : styles.modeBespoke
            }`}
          >
            <Symbol name={currentMode === 'rtw' ? 'checkroom' : currentMode === 'hybrid' ? 'hub' : 'straighten'} size={14} />
            {currentMode === 'rtw' ? 'Ready-to-Wear' : currentMode === 'hybrid' ? 'Hybrid' : 'Bespoke'}
          </span>

          <span
            className={`${styles.subBadge} ${
              shop.subscriptionStatus === 'active'
                ? styles.subActive
                : shop.subscriptionStatus === 'past_due'
                ? styles.subPastDue
                : styles.subFree
            }`}
          >
            {shop.subscriptionStatus === 'active'
              ? `Active ${shop.subscriptionPlan ? `(${shop.subscriptionPlan.toUpperCase()})` : ''}`
              : shop.subscriptionStatus === 'past_due'
              ? 'Past Due'
              : 'Free Plan'}
          </span>
        </div>
      </div>

      {/* ── Status Feedback Banner ── */}
      {banner && (
        <div
          className={`${styles.feedbackBanner} ${banner.type === 'success' ? styles.feedbackSuccess : styles.feedbackError}`}
          style={{ flexDirection: 'column', alignItems: 'flex-start' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Symbol name={banner.type === 'success' ? 'check_circle' : 'error'} size={16} />
            <span>{banner.text}</span>
          </div>
          {banner.recoveryLink && (
            <div style={{ display: 'flex', gap: 8, width: '100%', marginTop: 6 }}>
              <input
                type="text"
                readOnly
                value={banner.recoveryLink}
                className={styles.formInput}
                style={{ flex: 1, fontSize: '0.76rem' }}
                aria-label="Owner password recovery link"
              />
              <button
                type="button"
                className={styles.quickGrantBtn}
                onClick={() => {
                  navigator.clipboard?.writeText(banner.recoveryLink as string).then(() => {
                    setCopiedRecovery(true);
                    setTimeout(() => setCopiedRecovery(false), 2000);
                  });
                }}
              >
                <Symbol name={copiedRecovery ? 'check' : 'content_copy'} size={14} />
                <span>{copiedRecovery ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Tab Switcher ── */}
      <div className={styles.tabNav}>
        <button
          type="button"
          onClick={() => setActiveTab('mode')}
          className={`${styles.tabBtn} ${activeTab === 'mode' ? styles.tabBtnActive : ''}`}
        >
          <Symbol name="tune" size={14} />
          <span>Operating Mode</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('subscription')}
          className={`${styles.tabBtn} ${activeTab === 'subscription' ? styles.tabBtnActive : ''}`}
        >
          <Symbol name="verified" size={14} />
          <span>Subscription &amp; Plan</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className={`${styles.tabBtn} ${activeTab === 'profile' ? styles.tabBtnActive : ''}`}
        >
          <Symbol name="store" size={14} />
          <span>Workshop Profile</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ai')}
          className={`${styles.tabBtn} ${activeTab === 'ai' ? styles.tabBtnActive : ''}`}
        >
          <Symbol name="photo_library" size={14} />
          <span>AI Captures</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('security')}
          className={`${styles.tabBtn} ${activeTab === 'security' ? styles.tabBtnActive : ''}`}
        >
          <Symbol name="verified_user" size={14} />
          <span>Security &amp; Nudge</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('streak')}
          className={`${styles.tabBtn} ${activeTab === 'streak' ? styles.tabBtnActive : ''}`}
        >
          <Symbol name="local_fire_department" size={14} />
          <span>Streak &amp; XP</span>
        </button>
      </div>

      {/* ── TAB 1: Operating Mode Switcher ── */}
      {activeTab === 'mode' && (
        <div className={styles.panel}>
          <div>
            <h4 className={styles.panelTitle}>Shop Workflow & Operating Mode</h4>
            <p className={styles.panelDesc}>
              Control which tools this tailor sees. Changes reflect instantly inside their shop app.
            </p>
          </div>

          <div className={styles.modeGrid}>
            {/* Bespoke Option */}
            <button
              type="button"
              disabled={isPending}
              onClick={() => handleModeChange('bespoke')}
              className={`${styles.modeOption} ${currentMode === 'bespoke' ? styles.modeOptionSelected : ''}`}
            >
              <div className={styles.modeHeader}>
                <span className={styles.modeOptionTitle}>Bespoke (Custom Fit)</span>
                {currentMode === 'bespoke' && <span className={`${styles.modeBadgeTag} ${styles.modeBespoke}`}>Active</span>}
              </div>
              <p className={styles.modeOptionDetail}>
                Custom tailor workflow: individual client measurements, fabric cuts, fitting dates, and stage milestones.
              </p>
            </button>

            {/* Ready-to-Wear Option */}
            <button
              type="button"
              disabled={isPending}
              onClick={() => handleModeChange('rtw')}
              className={`${styles.modeOption} ${currentMode === 'rtw' ? styles.modeOptionSelected : ''}`}
            >
              <div className={styles.modeHeader}>
                <span className={styles.modeOptionTitle}>Ready-to-Wear (RTW)</span>
                {currentMode === 'rtw' && <span className={`${styles.modeBadgeTag} ${styles.modeRtw}`}>Active</span>}
              </div>
              <p className={styles.modeOptionDetail}>
                Standard apparel production: size variants (S/M/L/XL), bulk batch runs, and rack inventory tracking.
              </p>
            </button>

            {/* Hybrid Option */}
            <button
              type="button"
              disabled={isPending}
              onClick={() => handleModeChange('hybrid')}
              className={`${styles.modeOption} ${currentMode === 'hybrid' ? styles.modeOptionSelected : ''}`}
            >
              <div className={styles.modeHeader}>
                <span className={styles.modeOptionTitle}>Hybrid (Both Combined)</span>
                {currentMode === 'hybrid' && <span className={`${styles.modeBadgeTag} ${styles.modeHybrid}`}>Active</span>}
              </div>
              <p className={styles.modeOptionDetail}>
                Full-featured fashion business: sew custom made-to-measure orders alongside ready-to-wear collections.
              </p>
            </button>
          </div>
        </div>
      )}

      {/* ── TAB 2: Subscription & VIP Comping ── */}
      {activeTab === 'subscription' && (
        <div className={styles.panel}>
          <div>
            <h4 className={styles.panelTitle}>VIP Premium Comping & Overrides</h4>
            <p className={styles.panelDesc}>
              Grant complimentary VIP access, test periods, or sponsor this shop without requiring Paystack billing.
            </p>
          </div>

          <div className={styles.subSummaryBox}>
            <div className={styles.subSummaryDetails}>
              <span className={styles.subSummaryLabel}>Current Plan Status</span>
              <span className={styles.subSummaryValue}>
                {isWhitelisted
                  ? `Whitelisted VIP (${(shop.subscriptionPlan || 'pro').toUpperCase()})`
                  : shop.subscriptionStatus === 'active'
                  ? `Active ${shop.subscriptionPlan ? `(${shop.subscriptionPlan.toUpperCase()})` : 'Premium'}`
                  : shop.subscriptionStatus === 'past_due'
                  ? 'Past Due / In Grace Period'
                  : 'Free Tier'}
              </span>
            </div>
            <div className={styles.subSummaryDetails}>
              <span className={styles.subSummaryLabel}>
                {shop.subscriptionStatus === 'past_due' && shop.graceExpiresAt
                  ? 'Grace Period Ends'
                  : 'Valid Through'}
              </span>
              <span className={styles.subSummaryValue}>
                {isWhitelisted
                  ? 'Lifetime (No Billing)'
                  : shop.subscriptionStatus === 'past_due' && shop.graceExpiresAt
                  ? formatDate(shop.graceExpiresAt)
                  : formatDate(shop.currentPeriodEnd)}
              </span>
            </div>

            <div className={styles.quickGrantRow}>
              {isWhitelisted ? (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleToggleWhitelist(false)}
                  className={styles.quickGrantBtn}
                >
                  <Symbol name="remove_moderator" size={14} />
                  <span>Unwhitelist</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleToggleWhitelist(true, 'pro')}
                  className={styles.quickGrantBtn}
                >
                  <Symbol name="verified_user" size={14} />
                  <span>Whitelist VIP</span>
                </button>
              )}
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleQuickGrant(30, 'pro')}
                className={styles.quickGrantBtn}
              >
                <Symbol name="add_circle" size={14} />
                <span>+30d Pro</span>
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleQuickGrant(30, 'business')}
                className={styles.quickGrantBtn}
              >
                <Symbol name="workspace_premium" size={14} />
                <span>+30d Business</span>
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleQuickGrant(90, 'pro')}
                className={styles.quickGrantBtn}
              >
                <Symbol name="star" size={14} />
                <span>+90d Pro</span>
              </button>

              <button
                type="button"
                disabled={isPending}
                onClick={() => setShowCustomComp(!showCustomComp)}
                className={styles.quickGrantBtn}
              >
                <Symbol name="calendar_today" size={14} />
                <span>{showCustomComp ? 'Cancel' : 'Custom Grant'}</span>
              </button>

              {isCompedActive && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleRevertToFree}
                  className={`${styles.quickGrantBtn} ${styles.revertBtn}`}
                >
                  <Symbol name="close" size={14} />
                  <span>Revert to Free</span>
                </button>
              )}
            </div>
          </div>

          {/* Direct Status Override Form (Active, Trialing, Past Due, Paused, Free, Canceled) */}
          <form onSubmit={handleStatusOverrideSubmit} className={styles.customGrantForm}>
            <div className={styles.formGrid}>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Direct Status Override</label>
                <select
                  className={styles.formSelect}
                  value={overrideStatus}
                  onChange={(e) =>
                    setOverrideStatus(
                      e.target.value as 'active' | 'trialing' | 'past_due' | 'paused' | 'free' | 'canceled'
                    )
                  }
                >
                  <option value="active">Active</option>
                  <option value="trialing">Trialing</option>
                  <option value="past_due">Past Due (Grace Period)</option>
                  <option value="paused">Paused (Retain Catalogue Only)</option>
                  <option value="free">Free Tier</option>
                  <option value="canceled">Canceled</option>
                </select>
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Plan Tier</label>
                <select
                  className={styles.formSelect}
                  value={overridePlan}
                  onChange={(e) => setOverridePlan(e.target.value as 'free' | 'pro' | 'business')}
                >
                  <option value="free">Free</option>
                  <option value="pro">Bespoke Pro (₦2,699/mo)</option>
                  <option value="business">Bespoke Business (₦5,000/mo)</option>
                </select>
              </div>
              {overrideStatus === 'past_due' && (
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Grace Period (Days)</label>
                  <input
                    type="number"
                    min="1"
                    max="60"
                    className={styles.formInput}
                    value={overrideGraceDays}
                    onChange={(e) => setOverrideGraceDays(Number(e.target.value))}
                  />
                </div>
              )}
            </div>
            <button type="submit" disabled={isPending} className={styles.actionBtn}>
              {isPending ? 'Updating Status…' : 'Apply Status Override'}
            </button>
          </form>

          {showCustomComp && (
            <form onSubmit={handleCustomCompSubmit} className={styles.customGrantForm}>
              <div className={styles.formGrid}>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Target Plan</label>
                  <select
                    className={styles.formSelect}
                    value={compPlan}
                    onChange={(e) => setCompPlan(e.target.value)}
                  >
                    <option value="pro">Bespoke Pro (₦2,699/mo · up to 3 staff)</option>
                    <option value="business">Bespoke Business (₦5,000/mo · unlimited staff &amp; branches)</option>
                    <option value="growth">Legacy Growth (maps to Pro)</option>
                  </select>
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Days to Grant</label>
                  <input
                    type="number"
                    min="1"
                    max="730"
                    className={styles.formInput}
                    value={compDays}
                    onChange={(e) => setCompDays(Number(e.target.value))}
                  />
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Reason / Internal Note</label>
                  <input
                    type="text"
                    className={styles.formInput}
                    value={compReason}
                    onChange={(e) => setCompReason(e.target.value)}
                    placeholder="e.g. VIP tailor partnership, beta prize"
                  />
                </div>
              </div>

              <button type="submit" disabled={isPending} className={styles.actionBtn}>
                {isPending ? 'Applying Override…' : 'Apply VIP Grant'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* ── TAB 3: Workshop Profile & Storefront ── */}
      {activeTab === 'profile' && (
        <div className={styles.panel}>
          <div>
            <h4 className={styles.panelTitle}>Workshop Identity, Storefront &amp; Capacity</h4>
            <p className={styles.panelDesc}>
              Directly edit this shop&apos;s name, public storefront slug, contact details, currency, daily capacity, or vacation mode.
            </p>
          </div>
          <form onSubmit={handleProfileSave} className={styles.customGrantForm}>
            <div className={styles.formGrid}>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Workshop Name</label>
                <input
                  type="text"
                  className={styles.formInput}
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  required
                />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Public Storefront Slug (/studio/...)</label>
                <input
                  type="text"
                  className={styles.formInput}
                  value={profileSlug}
                  onChange={(e) => setProfileSlug(e.target.value)}
                  placeholder="my-workshop-slug"
                />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Phone / WhatsApp</label>
                <input
                  type="text"
                  className={styles.formInput}
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  placeholder="+234..."
                />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Currency</label>
                <select
                  className={styles.formSelect}
                  value={profileCurrency}
                  onChange={(e) => setProfileCurrency(e.target.value)}
                >
                  <option value="NGN">NGN (₦)</option>
                  <option value="USD">USD ($)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GHS">GHS (₵)</option>
                  <option value="KES">KES (KSh)</option>
                  <option value="ZAR">ZAR (R)</option>
                </select>
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Daily Order Capacity</label>
                <input
                  type="number"
                  min="1"
                  max="500"
                  className={styles.formInput}
                  value={profileCapacity}
                  onChange={(e) => setProfileCapacity(e.target.value)}
                  placeholder="Unset"
                />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Address</label>
                <input
                  type="text"
                  className={styles.formInput}
                  value={profileAddress}
                  onChange={(e) => setProfileAddress(e.target.value)}
                  placeholder="Workshop street address"
                />
              </div>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', marginTop: 4 }}>
              <input
                type="checkbox"
                checked={profileVacation}
                onChange={(e) => setProfileVacation(e.target.checked)}
              />
              <span>Vacation / Sabbatical Mode active (pauses streak decay)</span>
            </label>
            <button type="submit" disabled={isPending} className={styles.actionBtn}>
              {isPending ? 'Saving Profile…' : 'Save Workshop Profile'}
            </button>
          </form>
        </div>
      )}

      {/* ── TAB 4: AI Smart Captures Quota ── */}
      {activeTab === 'ai' && (
        <div className={styles.panel}>
          <div>
            <h4 className={styles.panelTitle}>AI Smart Captures Usage &amp; Quota Reset</h4>
            <p className={styles.panelDesc}>
              Monitor notebook scans and Gemini AI voice captures for this workshop, and reset today&apos;s daily limit if a tailor hits a cap during onboarding or support.
            </p>
          </div>
          <div className={styles.streakStrip}>
            <div className={styles.streakItem}>
              <span className={styles.streakItemLabel}>Used Today</span>
              <span className={styles.streakItemValue}>{shop.aiCapturesToday ?? 0}</span>
            </div>
            <div className={styles.streakItem}>
              <span className={styles.streakItemLabel}>Used This Month</span>
              <span className={styles.streakItemValue}>{shop.aiCapturesMonth ?? 0}</span>
            </div>
          </div>
          <div>
            <button
              type="button"
              disabled={isPending}
              onClick={handleResetAiQuota}
              className={styles.quickGrantBtn}
            >
              <Symbol name="sync" size={14} />
              <span>Reset Today&apos;s AI Quota</span>
            </button>
          </div>
        </div>
      )}

      {/* ── TAB 5: Security, Access & Direct Nudge ── */}
      {activeTab === 'security' && (
        <div className={styles.panel}>
          <div>
            <h4 className={styles.panelTitle}>Direct Nudge, Recovery &amp; Workshop Suspension</h4>
            <p className={styles.panelDesc}>
              Send an immediate in-app notification to this workshop, generate an owner password reset link, or suspend/reactivate all login access.
            </p>
          </div>

          <form onSubmit={handleSendNudge} className={styles.customGrantForm}>
            <div className={styles.formGrid}>
              <div className={styles.formGroup} style={{ gridColumn: '1 / -1' }}>
                <label className={styles.formLabel}>Notification Title</label>
                <input
                  type="text"
                  className={styles.formInput}
                  value={nudgeTitle}
                  onChange={(e) => setNudgeTitle(e.target.value)}
                  required
                />
              </div>
              <div className={styles.formGroup} style={{ gridColumn: '1 / -1' }}>
                <label className={styles.formLabel}>Direct Message to Workshop</label>
                <input
                  type="text"
                  className={styles.formInput}
                  value={nudgeMessage}
                  onChange={(e) => setNudgeMessage(e.target.value)}
                  placeholder="Write an in-app alert or support follow-up..."
                  required
                />
              </div>
            </div>
            <button type="submit" disabled={isPending} className={styles.actionBtn}>
              {isPending ? 'Sending…' : 'Send Direct Notification'}
            </button>
          </form>

          <div className={styles.quickGrantRow}>
            {ownerEmail && (
              <button
                type="button"
                disabled={isPending}
                onClick={handleOwnerPasswordReset}
                className={styles.quickGrantBtn}
              >
                <Symbol name="lock_reset" size={14} />
                <span>Generate Owner Password Reset Link</span>
              </button>
            )}
            <button
              type="button"
              disabled={isPending}
              onClick={handleToggleWorkshopSuspension}
              className={`${styles.quickGrantBtn} ${!isWorkshopSuspended ? styles.revertBtn : ''}`}
            >
              <Symbol name={isWorkshopSuspended ? 'check_circle' : 'warning'} size={14} />
              <span>{isWorkshopSuspended ? 'Reactivate Entire Workshop' : 'Suspend Entire Workshop'}</span>
            </button>
          </div>
        </div>
      )}

      {/* ── TAB 6: Daily Streak & Stats ── */}
      {activeTab === 'streak' && (
        <div className={styles.panel}>
          <div>
            <h4 className={styles.panelTitle}>Daily Streak &amp; Resilience Doctor</h4>
            <p className={styles.panelDesc}>
              Tailors build streaks by recording orders and delivering garments daily. If a streak broke due to connectivity, you can restore it here.
            </p>
          </div>

          <div className={styles.streakStrip}>
            <div className={styles.streakItem}>
              <span className={styles.streakItemLabel}>Current Streak</span>
              <span className={styles.streakItemValue}>
                {shop.streakCurrent} {shop.streakCurrent === 1 ? 'day' : 'days'}
              </span>
            </div>

            <div className={styles.streakItem}>
              <span className={styles.streakItemLabel}>All-Time Best</span>
              <span className={styles.streakItemValue}>
                {shop.streakBest} days
              </span>
            </div>

            <div className={styles.streakItem}>
              <span className={styles.streakItemLabel}>Streak Freezes</span>
              <span className={styles.streakItemValue}>
                {shop.streakFreezes} left
              </span>
            </div>

            <div className={styles.streakItem}>
              <span className={styles.streakItemLabel}>Experience Points</span>
              <span className={styles.streakItemValue}>
                {shop.xp} XP
              </span>
            </div>
          </div>

          {!showStreakEdit ? (
            <button
              type="button"
              disabled={isPending}
              onClick={() => {
                setTargetStreak(shop.streakCurrent);
                setTargetBest(shop.streakBest);
                setTargetFreezes(shop.streakFreezes);
                setBonusXp(0);
                setShowStreakEdit(true);
              }}
              className={styles.quickGrantBtn}
            >
              <Symbol name="build" size={14} />
              <span>Adjust Streak or Add Freezes</span>
            </button>
          ) : (
            <form onSubmit={handleStreakSubmit} className={styles.streakForm}>
              <div className={styles.formGrid}>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Current Streak (days)</label>
                  <input
                    type="number"
                    min="0"
                    max="999"
                    className={styles.formInput}
                    value={targetStreak}
                    onChange={(e) => setTargetStreak(Number(e.target.value))}
                  />
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Best Streak (days)</label>
                  <input
                    type="number"
                    min="0"
                    max="999"
                    className={styles.formInput}
                    value={targetBest}
                    onChange={(e) => setTargetBest(Number(e.target.value))}
                  />
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Streak Freezes</label>
                  <input
                    type="number"
                    min="0"
                    max="50"
                    className={styles.formInput}
                    value={targetFreezes}
                    onChange={(e) => setTargetFreezes(Number(e.target.value))}
                  />
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Add Bonus XP</label>
                  <input
                    type="number"
                    min="0"
                    max="10000"
                    step="50"
                    className={styles.formInput}
                    value={bonusXp}
                    onChange={(e) => setBonusXp(Number(e.target.value))}
                  />
                </div>

                <div className={styles.formGroup} style={{ gridColumn: '1 / -1' }}>
                  <label className={styles.formLabel}>Reason / Internal Note</label>
                  <input
                    type="text"
                    className={styles.formInput}
                    value={streakNote}
                    onChange={(e) => setStreakNote(e.target.value)}
                    placeholder="e.g. Restored streak after network downtime"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                <button type="submit" disabled={isPending} className={styles.actionBtn}>
                  {isPending ? 'Saving…' : 'Save Adjustments'}
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setShowStreakEdit(false)}
                  className={styles.quickGrantBtn}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
