'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useSidebar } from '@/contexts/SidebarContext';
import styles from './SidebarMenu.module.css';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { NAV_ITEMS } from '@/lib/constants';
import CustomNavIcon from "@/components/ui/CustomNavIcon/CustomNavIcon";
import Symbol from '@/components/ui/Symbol/Symbol';
import { ROUTES } from '@/lib/routes';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import BottomSheet from '@/components/ui/BottomSheet/BottomSheet';
import { ExportDataButton, AccountDangerZone } from '@/components/settings/AccountDangerZone';
import OnlineIndicator from '@/components/ui/OnlineIndicator/OnlineIndicator';
import BrandIcon from '@/components/ui/BrandIcon/BrandIcon';
import CircleIconButton from '@/components/ui/CircleIconButton/CircleIconButton';
import { getStaffDisplayRole } from '@/lib/types';

export default function SidebarMenu() {
  const { isMenuOpen, setMenuOpen, isCollapsed, toggleCollapse } = useSidebar();
  const router = useRouter();
  const pathname = usePathname();
  const [showProfile, setShowProfile] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  const { isOwner, user, logout } = useAuth();
  const { currentShop, shops, activeBranchId, setActiveBranchId } = useData();
  const initial = user?.name?.charAt(0) || user?.email?.charAt(0) || 'U';

  const mode = currentShop?.businessMode || 'bespoke';
  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (item.ownerOnly && !isOwner) return false;
    if (item.bespokeOnly && mode === 'rtw') return false;
    if (item.rtwOnly && mode === 'bespoke') return false;
    return true;
  });

  const shopName = currentShop?.name || 'Studio';

  async function handleLogout() {
    logout();
  }

  // Close profile menu when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setShowProfileMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const renderNavGroup = (title: string, items: typeof visibleNavItems, additionalLinks?: React.ReactNode) => {
    if (items.length === 0 && !additionalLinks) return null;
    return (
      <div className={styles.navSection}>
        <div className={styles.navSectionTitle}>{title}</div>
        {items.map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(item.href + '/');
          return (
            <Link
              href={item.href}
              key={item.href}
              prefetch={true}
              className={`${styles.menuItem} ${isActive ? styles.active : ''}`}
              onClick={() => setMenuOpen(false)}
              onMouseEnter={() => router.prefetch(item.href)}
              onTouchStart={() => router.prefetch(item.href)}
              title={isCollapsed ? item.label : undefined}
              data-tour-id={item.tourId}
            >
              <CustomNavIcon name={item.icon} className={styles.menuIcon} />
              <span className={styles.menuText}>{item.label}</span>
            </Link>
          );
        })}
        {additionalLinks}
      </div>
    );
  };

  const mainGroup = visibleNavItems.filter(i => ['/dashboard', '/calendar', '/production', '/stock'].includes(i.href));
  const workspaceGroup = visibleNavItems.filter(i => ['/customers', '/fabrics'].includes(i.href));
  const marketingGroup = visibleNavItems.filter(i => ['/catalogues'].includes(i.href));
  const financeGroup = visibleNavItems.filter(i => ['/collections', '/reconciliation'].includes(i.href));

  return (
    <div className={`${styles.sidebar} ${isMenuOpen ? styles.open : ''} ${isCollapsed ? styles.collapsed : ''}`}>
      {/* Top Bar / Branding Container */}
      <div className={styles.topRow}>
        {/* Mobile Top Row (Profile Avatar and Close Button) */}
        <div className={styles.mobileTopRow}>
          <CircleIconButton
            icon={<CustomNavIcon name="person" className={styles.iconUser} />}
            onClick={() => setShowProfile(true)}
            ariaLabel="Profile Settings"
          />
          <BrandIcon alt={shopName} className={styles.mobileLogo} />
        </div>

        {/* Desktop Branding (Logo & Shop Name) */}
        <div className={styles.desktopBranding}>
          <BrandIcon alt={shopName} className={styles.desktopLogo} />
          <span className={styles.desktopTitle} title={shopName}>{shopName.toUpperCase()}</span>
          {!isCollapsed && (
            <div style={{ marginTop: '8px' }}>
              <OnlineIndicator />
            </div>
          )}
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

      {/* Desktop Grouped Navigation */}
      <nav className={styles.mainNav}>
        {renderNavGroup('Main', mainGroup)}
        {renderNavGroup('Workspace', workspaceGroup)}
        {renderNavGroup('Storefront', marketingGroup, (
          currentShop ? (
            <Link href={ROUTES.portfolio} className={styles.menuItem} title={isCollapsed ? 'My Portfolio' : undefined} onClick={() => setMenuOpen(false)}>
              <CustomNavIcon name="favorite" className={styles.menuIcon} />
              <span className={styles.menuText}>My Portfolio</span>
            </Link>
          ) : null
        ))}
        {renderNavGroup('Finance', financeGroup)}
      </nav>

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

      {/* Desktop Footer */}
      <div className={styles.desktopFooter} ref={profileMenuRef}>
        <OnlineIndicator className={styles.mobileOnlineIndicator} />

        {/* Profile Card / User Menu */}
        <button
          className={styles.profileCard}
          onClick={() => setShowProfileMenu(!showProfileMenu)}
          title={isCollapsed ? "User Menu" : undefined}
        >
          <div className={styles.profileAvatar}>
            {initial.toUpperCase()}
          </div>
          <div className={styles.profileInfo}>
            <span className={styles.profileName}>{user?.name || user?.email || 'Staff User'}</span>
            <span className={styles.profileRole}>{getStaffDisplayRole(user || {})}</span>
          </div>
        </button>

        {showProfileMenu && (
          <div className={styles.profileMenu}>
            {isOwner ? (
              <Link
                href={ROUTES.settings}
                className={styles.profileMenuItem}
                onClick={() => { setShowProfileMenu(false); setMenuOpen(false); }}
              >
                <CustomNavIcon name="settings" />
                Settings
              </Link>
            ) : (
              <Link
                href={ROUTES.settingsAccount}
                className={styles.profileMenuItem}
                onClick={() => { setShowProfileMenu(false); setMenuOpen(false); }}
              >
                <CustomNavIcon name="settings" />
                Account &amp; Profile
              </Link>
            )}
            <Link
              href={ROUTES.settingsAccount}
              className={styles.profileMenuItem}
              onClick={() => { setShowProfileMenu(false); setMenuOpen(false); }}
            >
              <CustomNavIcon name="person" />
              Your Profile
            </Link>
            <div className={styles.profileMenuDivider} />
            <button
              className={`${styles.profileMenuItem} ${styles.danger}`}
              onClick={() => { setShowProfileMenu(false); handleLogout(); }}
            >
              <CustomNavIcon name="logout" />
              Log Out
            </button>
          </div>
        )}

        <button
          className={styles.collapseToggle}
          onClick={toggleCollapse}
          title={isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
        >
          <CustomNavIcon name={isCollapsed ? "chevron_right" : "chevron_left"} className={styles.logoutIcon} />
          <span className={styles.logoutText}>Collapse</span>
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
