'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useToast } from '@/contexts/ToastContext';
import { useIsDesktop } from '@/lib/hooks/useIsDesktop';
import { createClient } from '@/lib/supabase/client';
import PageLayout from '@/components/layout/PageLayout/PageLayout';
import TopBar from '@/components/layout/TopBar/TopBar';
import Avatar from '@/components/ui/Avatar/Avatar';
import Button from '@/components/ui/Button/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog/ConfirmDialog';
import Symbol from '@/components/ui/Symbol/Symbol';
import { ExportDataButton, AccountDangerZone } from '@/components/settings/AccountDangerZone';
import { leaveWorkshopForOwnShopAction, updateMarketingConsentAction } from '@/app/auth-actions';
import PushNotificationToggle from '../_components/PushNotificationToggle';
import NotificationPreferencesCard from '../_components/NotificationPreferencesCard';
import { compressImage } from '@/lib/compressImage';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import { ROUTES } from '@/lib/routes';
import { getStaffDisplayRole } from '@/lib/types';
import styles from './page.module.css';

export default function AccountSettingsPage() {
  const router = useRouter();
  const { user, updateAvatar, refreshProfile, logout } = useAuth();
  const { currentShop } = useData();
  const { showToast } = useToast();
  const isDesktop = useIsDesktop();
  const isOrgAdmin = user?.role === 'OrgAdmin';

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [confirmRemoveAvatar, setConfirmRemoveAvatar] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showStartOwnShopConfirm, setShowStartOwnShopConfirm] = useState(false);
  const [leavingWorkshop, setLeavingWorkshop] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState<boolean>(Boolean(user?.marketingOptIn));
  const [savingMarketing, setSavingMarketing] = useState(false);

  const handleToggleMarketingConsent = async () => {
    const nextValue = !marketingOptIn;
    setMarketingOptIn(nextValue);
    setSavingMarketing(true);
    try {
      const res = await updateMarketingConsentAction(nextValue);
      if ('error' in res) {
        setMarketingOptIn(!nextValue);
        showToast(res.error, 'error');
        return;
      }
      await refreshProfile();
      showToast(
        nextValue
          ? 'Subscribed to MyStitchBook product updates and tips'
          : 'Unsubscribed from product update emails',
        'success'
      );
    } catch (err) {
      setMarketingOptIn(!nextValue);
      showToast(err instanceof Error ? err.message : 'Could not update email preference', 'error');
    } finally {
      setSavingMarketing(false);
    }
  };

  const handleLeaveForOwnShop = async () => {
    setLeavingWorkshop(true);
    try {
      const res = await leaveWorkshopForOwnShopAction();
      if (res?.error) {
        showToast(res.error, 'error');
        setLeavingWorkshop(false);
        return;
      }
      setShowStartOwnShopConfirm(false);
      if (typeof window !== 'undefined') {
        localStorage.removeItem('mtb-swr-cache');
      }
      await refreshProfile();
      router.replace(ROUTES.onboarding);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not leave workshop right now', 'error');
      setLeavingWorkshop(false);
    }
  };

  const handleUploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile || !user?.uid) return;
    setUploadingAvatar(true);
    try {
      const file = await compressImage(rawFile, { maxDimension: 512 });
      const supabase = createClient();
      const ext = file.name.split('.').pop() || 'jpg';
      const path = `${user.uid}/avatar-${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from('avatars').upload(path, file, {
        cacheControl: '3600',
        upsert: false,
      });
      if (uploadError) throw new Error(uploadError.message);
      const avatarUrl = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
      await updateAvatar(avatarUrl);
      showToast('Profile picture updated', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to upload photo', 'error');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleRemoveAvatar = async () => {
    setConfirmRemoveAvatar(false);
    await updateAvatar('');
    showToast('Profile picture removed', 'success');
  };

  return (
    <PageLayout
      width={isDesktop ? 'full' : 'narrow'}
      header={
        !isDesktop ? (
          <TopBar
            title="Account"
            showBack
            onBack={() => router.push(ROUTES.settings)}
          />
        ) : undefined
      }
    >
      <div className={styles.container}>
        {isDesktop && (
          <header className={styles.desktopHeader}>
            <div>
              <h1 className={styles.desktopTitle}>Account &amp; Security</h1>
              <p className={styles.desktopSubtitle}>
                Manage your personal profile, alerts, data exports, and active session.
              </p>
            </div>
          </header>
        )}

        <div className={isDesktop ? styles.desktopGrid : undefined}>
          <div className={isDesktop ? styles.identityCol : undefined}>
            {/* Identity Group Card */}
            <div className={styles.groupCard}>
              <div className={styles.identityRow}>
                <Avatar name={user?.name || 'Owner'} imageUrl={user?.avatarUrl} size="lg" />
                <div className={styles.identityText}>
                  <div className={styles.nameRow}>
                    <span className={styles.identityName}>{user?.name}</span>
                    <span className={styles.identityRole}>{getStaffDisplayRole(user || {})}</span>
                  </div>
                  <span className={styles.identityEmail}>{user?.email}</span>
                </div>
              </div>

              {FEATURE_FLAGS.profilePictures && (
                <div className={styles.avatarActionsRow}>
                  <label className={styles.editPhotoAction}>
                    <input type="file" accept="image/*" hidden onChange={handleUploadAvatar} />
                    <Symbol name={uploadingAvatar ? 'progress_activity' : 'photo_camera'} size={18} />
                    <span>{uploadingAvatar ? 'Uploading…' : user?.avatarUrl ? 'Change Photo' : 'Upload Photo'}</span>
                  </label>
                  {user?.avatarUrl && (
                    <button type="button" className={styles.removePhotoAction} onClick={() => setConfirmRemoveAvatar(true)}>
                      Remove
                    </button>
                  )}
                </div>
              )}
            </div>

            {isDesktop && (
              <div className={styles.groupCard}>
                <button
                  type="button"
                  className={styles.logoutBtn}
                  onClick={() => setShowLogoutConfirm(true)}
                >
                  <Symbol name="logout" size={18} />
                  <span>Log Out</span>
                </button>
              </div>
            )}
          </div>

          <div className={isDesktop ? styles.settingsCol : undefined}>

            {/* WhatsApp-Style Settings & Tools Card */}
            <div className={styles.groupCard}>
              <div className={styles.rowItemWrap}>
                <PushNotificationToggle />
              </div>
              {FEATURE_FLAGS.dataExport && (
                <div className={styles.rowItemWrap}>
                  <ExportDataButton shopName={currentShop?.name || 'shop'} />
                </div>
              )}
            </div>

            {/* Noise & Automated Reminder Control */}
            <div className={styles.groupCard}>
              <NotificationPreferencesCard />
            </div>

            {/* Email Updates & Marketing Consent Control */}
            <div className={styles.groupCard} data-testid="marketing-email-preferences-card">
              <label
                htmlFor="account-marketing-opt-in"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '14px',
                  padding: '16px',
                  cursor: savingMarketing ? 'not-allowed' : 'pointer',
                  opacity: savingMarketing ? 0.7 : 1,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '14px', color: 'var(--sf-text-primary)' }}>
                    <Symbol name="mail" size={18} />
                    <span>Product Updates &amp; Tailoring Tips</span>
                  </div>
                  <span style={{ fontSize: '12px', color: 'var(--sf-text-secondary)', lineHeight: 1.45 }}>
                    Receive occasional product updates, tailoring tips, and offers from MyStitchBook by email. Unsubscribe anytime.
                  </span>
                </div>
                <input
                  id="account-marketing-opt-in"
                  type="checkbox"
                  checked={marketingOptIn}
                  disabled={savingMarketing}
                  onChange={handleToggleMarketingConsent}
                  aria-label="Receive product updates and tailoring tips by email"
                  style={{
                    width: '20px',
                    height: '20px',
                    flexShrink: 0,
                    accentColor: 'var(--sf-brand-primary)',
                    cursor: savingMarketing ? 'not-allowed' : 'pointer',
                  }}
                />
              </label>
            </div>

            {/* Non-Owner Team Member Graduation Card */}
            {user && !isOrgAdmin && (
              <div className={styles.groupCard}>
                <div className={styles.rowItemWrap} style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '15px', color: 'var(--sf-text-primary)' }}>
                    <Symbol name="storefront" size={18} />
                    <span>Start Your Own Workshop</span>
                  </div>
                  <p style={{ margin: 0, fontSize: '13px', color: 'var(--sf-text-secondary)', lineHeight: 1.5 }}>
                    Ready to run your own tailoring business? Leave {currentShop?.name || 'this workshop'} and open your own shop as an admin using your same email and password.
                  </p>
                  <div>
                    <Button
                      variant="secondary"
                      onClick={() => setShowStartOwnShopConfirm(true)}
                      loading={leavingWorkshop}
                    >
                      Leave Workshop &amp; Open My Own Shop
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* WhatsApp-Style Account Management / Danger Zone Card */}
            <div className={styles.groupCard}>
              <div className={styles.rowItemWrap}>
                <AccountDangerZone isOwner={isOrgAdmin} onClosingProfile={() => router.push(ROUTES.settings)} />
              </div>
            </div>

            {!isDesktop && (
              <div className={styles.groupCard}>
                <button
                  type="button"
                  className={styles.logoutBtn}
                  onClick={() => setShowLogoutConfirm(true)}
                >
                  <Symbol name="logout" size={18} />
                  <span>Log Out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmRemoveAvatar}
        onClose={() => setConfirmRemoveAvatar(false)}
        onConfirm={handleRemoveAvatar}
        title="Remove your profile picture?"
        description="Your initials will be shown instead."
        confirmLabel="Remove"
      />

      <ConfirmDialog
        isOpen={showStartOwnShopConfirm}
        onClose={() => setShowStartOwnShopConfirm(false)}
        onConfirm={handleLeaveForOwnShop}
        title="Leave this workshop and start your own?"
        description={`You will detach from ${currentShop?.name || 'your current workshop'} and go straight to workshop setup using your same email and password. Past orders in ${currentShop?.name || 'the workshop'} stay intact.`}
        confirmLabel={leavingWorkshop ? 'Preparing…' : 'Continue to Setup'}
        loading={leavingWorkshop}
      />

      <ConfirmDialog
        isOpen={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={logout}
        title="Log out of MyStitchBook?"
        description="You will need to sign in again to access your workshop records."
        confirmLabel="Log Out"
      />
    </PageLayout>
  );
}
