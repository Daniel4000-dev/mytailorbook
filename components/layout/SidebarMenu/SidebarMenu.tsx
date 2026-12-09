'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSidebar } from '@/contexts/SidebarContext';
import styles from './SidebarMenu.module.css';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import CustomNavIcon from "@/components/ui/CustomNavIcon/CustomNavIcon";
import { ROUTES } from '@/lib/routes';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import BottomSheet from '@/components/ui/BottomSheet/BottomSheet';
import { ExportDataButton, AccountDangerZone } from '@/components/settings/AccountDangerZone';
import OnlineIndicator from '@/components/ui/OnlineIndicator/OnlineIndicator';
import BrandIcon from '@/components/ui/BrandIcon/BrandIcon';
import CircleIconButton from '@/components/ui/CircleIconButton/CircleIconButton';
import { getStaffDisplayRole } from '@/lib/types';

export default function SidebarMenu() {
  const { isMenuOpen, setMenuOpen } = useSidebar();
  const router = useRouter();
  const [showProfile, setShowProfile] = useState(false);

  const { isOwner, user, logout } = useAuth();
  const { currentShop, shops, activeBranchId, setActiveBranchId } = useData();
  const mode = currentShop?.businessMode || 'bespoke';
  const shopName = currentShop?.name || 'Workshop';

  async function handleLogout() {
    logout();
  }

  return (
    <div className={`${styles.sidebar} ${isMenuOpen ? styles.open : ''}`}>
      {/* Top Bar / Branding Container */}
      <div className={styles.topRow}>
        {/* Mobile Top Row (Profile Avatar and Logo) */}
        <div className={styles.mobileTopRow}>
          <CircleIconButton
            icon={<CustomNavIcon name="person" className={styles.iconUser} />}
            onClick={() => setShowProfile(true)}
            ariaLabel="Profile Settings"
          />
          <BrandIcon alt={shopName} className={styles.mobileLogo} />
        </div>
      </div>

      {FEATURE_FLAGS.orgBranchMultiTenancy && isOwner && shops && shops.length > 1 && (
        <select
          className={styles.branchSwitcher}
          value={activeBranchId ?? ''}
          onChange={(e) => setActiveBranchId(e.target.value)}
          aria-label="Switch branch"
        >
          {shops.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}{branch.isPrimary ? ' (Primary)' : ''}
            </option>
          ))}
        </select>
      )}

      {/* Mobile-only Nav (Flattened for bottom sheet style) */}
      <div className={styles.mobileOnlyNav}>
        <Link
          href={ROUTES.calendar}
          prefetch={true}
          className={styles.menuItem}
          onClick={() => setMenuOpen(false)}
          onTouchStart={() => router.prefetch(ROUTES.calendar)}
        >
          <CustomNavIcon name="calendar_month" className={styles.menuIcon} />
          <span className={styles.menuText}>Calendar</span>
        </Link>
        <Link
          href={ROUTES.portfolio}
          prefetch={true}
          className={styles.menuItem}
          onClick={() => setMenuOpen(false)}
          onTouchStart={() => router.prefetch(ROUTES.portfolio)}
        >
          <CustomNavIcon name="favorite" className={styles.menuIcon} />
          <span className={styles.menuText}>My Portfolio</span>
        </Link>
        <Link
          href={ROUTES.catalogues}
          prefetch={true}
          className={styles.menuItem}
          onClick={() => setMenuOpen(false)}
          onTouchStart={() => router.prefetch(ROUTES.catalogues)}
        >
          <CustomNavIcon name="collections_bookmark" className={styles.menuIcon} />
          <span className={styles.menuText}>Lookbooks</span>
        </Link>
        {isOwner && (mode === 'rtw' || mode === 'hybrid') && (
          <Link
            href={ROUTES.stock}
            prefetch={true}
            className={styles.menuItem}
            onClick={() => setMenuOpen(false)}
            onTouchStart={() => router.prefetch(ROUTES.stock)}
          >
            <CustomNavIcon name="storefront" className={styles.menuIcon} />
            <span className={styles.menuText}>Stock / POS</span>
          </Link>
        )}
        {/* Tailor Circle commented out */}
        {/* <Link
          href={ROUTES.circle}
          prefetch={true}
          className={styles.menuItem}
          onClick={() => setMenuOpen(false)}
          onTouchStart={() => router.prefetch(ROUTES.circle)}
        >
          <CustomNavIcon name="groups" className={styles.menuIcon} />
          <span className={styles.menuText}>Tailor Circle</span>
        </Link> */}
        {isOwner && (
          <Link
            href={ROUTES.collections}
            prefetch={true}
            className={styles.menuItem}
            onClick={() => setMenuOpen(false)}
            onTouchStart={() => router.prefetch(ROUTES.collections)}
          >
            <CustomNavIcon name="account_balance_wallet" className={styles.menuIcon} />
            <span className={styles.menuText}>Collections</span>
          </Link>
        )}
        {isOwner && (
          <Link
            href={ROUTES.reconciliation}
            prefetch={true}
            className={styles.menuItem}
            onClick={() => setMenuOpen(false)}
            onTouchStart={() => router.prefetch(ROUTES.reconciliation)}
          >
            <CustomNavIcon name="point_of_sale" className={styles.menuIcon} />
            <span className={styles.menuText}>Cash Book</span>
          </Link>
        )}
        <Link
          href={isOwner ? ROUTES.settings : ROUTES.settingsAccount}
          prefetch={true}
          className={styles.menuItem}
          onClick={() => setMenuOpen(false)}
          onTouchStart={() => router.prefetch(isOwner ? ROUTES.settings : ROUTES.settingsAccount)}
        >
          <CustomNavIcon name="settings" className={styles.menuIcon} />
          <span className={styles.menuText}>{isOwner ? 'Settings' : 'Account & Profile'}</span>
        </Link>
      </div>

      {/* Mobile Footer */}
      <div className={styles.mobileFooter}>
        <OnlineIndicator className={styles.mobileOnlineIndicator} />
        <button
          className={styles.logoutBtn}
          onClick={handleLogout}
        >
          <CustomNavIcon name="logout" className={styles.logoutIcon} />
          <span className={styles.logoutText}>Logout</span>
        </button>
      </div>

      <BottomSheet isOpen={showProfile} onClose={() => setShowProfile(false)}>
        <div style={{ padding: 'var(--sf-space-md)', display: 'flex', flexDirection: 'column', gap: 'var(--sf-space-md)' }}>
          <div>
            <h3 style={{ fontSize: 'var(--sf-text-lg)', fontWeight: 'var(--sf-weight-semibold)', color: 'var(--sf-text-primary)' }}>
              {user?.name || 'Profile'}
            </h3>
            <p style={{ fontSize: 'var(--sf-text-sm)', color: 'var(--sf-text-secondary)', marginTop: 'var(--sf-space-xs)' }}>
              {getStaffDisplayRole(user || {})} · {user?.email}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowProfile(false);
              router.push(ROUTES.settingsAccount);
            }}
            style={{
              padding: 'var(--sf-space-sm) var(--sf-space-md)',
              borderRadius: 'var(--sf-radius-md)',
              border: '1px solid var(--sf-border-light)',
              background: 'var(--sf-bg-surface-secondary)',
              color: 'var(--sf-text-primary)',
              fontWeight: 'var(--sf-weight-medium)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 'var(--sf-space-sm)',
              cursor: 'pointer'
            }}
          >
            <CustomNavIcon name="person" />
            Manage Account &amp; Photo
          </button>
          <button
            onClick={() => {
              setShowProfile(false);
              handleLogout();
            }}
            style={{
              padding: 'var(--sf-space-sm) var(--sf-space-md)',
              borderRadius: 'var(--sf-radius-md)',
              border: 'none',
              background: 'var(--sf-error-bg)',
              color: 'var(--sf-error)',
              fontWeight: 'var(--sf-weight-medium)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 'var(--sf-space-sm)',
              cursor: 'pointer'
            }}
          >
            <CustomNavIcon name="logout" />
            Logout
          </button>

          {FEATURE_FLAGS.dataExport && isOwner && <ExportDataButton shopName={shopName} />}

          <AccountDangerZone isOwner={isOwner} onClosingProfile={() => setShowProfile(false)} />
        </div>
      </BottomSheet>
    </div>
  );
}
