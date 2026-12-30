'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useAssistant } from '@/contexts/AssistantContext';
import { ROUTES } from '@/lib/routes';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import { hasEnoughShopHealthData } from '@/lib/shopHealth';
import { getStaffDisplayRole } from '@/lib/types';
import BrandIcon from '@/components/ui/BrandIcon/BrandIcon';
import SeasonalLogoWrap from '@/components/ui/SeasonalLogoWrap/SeasonalLogoWrap';
import OnlineIndicator from '@/components/ui/OnlineIndicator/OnlineIndicator';
import Symbol from '@/components/ui/Symbol/Symbol';
import CustomNavIcon from '@/components/ui/CustomNavIcon/CustomNavIcon';
import styles from './DesktopTopNav.module.css';

type TopSectionKey = 'overview' | 'production' | 'customers' | 'finance' | 'health' | 'storefront' | 'settings';

interface TopTab {
  key: TopSectionKey;
  label: string;
  href: string;
}

interface SubTab {
  label: string;
  href: string;
}

export default function DesktopTopNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isOwner, logout, loading: authLoading } = useAuth();
  const { currentShop, shops, activeBranchId, setActiveBranchId, isLoaded, orders, customers } = useData();
  const { openAssistant } = useAssistant();
  const healthUnlocked = isOwner && hasEnoughShopHealthData(orders, customers);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const mode = currentShop?.businessMode || 'bespoke';
  const isAccountant = user?.role === 'Accountant';
  const canSeeFinance = isOwner || isAccountant;
  const isShopLoading = !mounted || ((authLoading || isLoaded === false) && !currentShop?.name);
  const shopName = currentShop?.name || 'My Workshop';
  const shopLogoUrl = currentShop?.logoUrl || '';
  const initial = (currentShop?.name?.charAt(0) || user?.name?.charAt(0) || user?.email?.charAt(0) || 'W').toUpperCase();

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const matchesPath = (prefix: string) =>
    pathname === prefix || pathname.startsWith(`${prefix}/`);

  const activeSection: TopSectionKey = (() => {
    if (matchesPath(ROUTES.production) || matchesPath(ROUTES.fabrics) || matchesPath(ROUTES.calendar) || matchesPath(ROUTES.stock)) {
      return 'production';
    }
    if (matchesPath(ROUTES.customers)) return 'customers';
    if (matchesPath(ROUTES.collections) || matchesPath(ROUTES.reconciliation) || matchesPath(ROUTES.reports) || matchesPath(ROUTES.quotes)) {
      return 'finance';
    }
    if (matchesPath(ROUTES.health)) return 'health';
    if (matchesPath(ROUTES.portfolio) || matchesPath(ROUTES.catalogues) || matchesPath(ROUTES.inventory) || matchesPath(ROUTES.styles)) {
      return 'storefront';
    }
    if (matchesPath(ROUTES.settings)) return 'settings';
    return 'overview';
  })();

  const topTabs: TopTab[] = [
    { key: 'overview', label: 'Overview', href: ROUTES.dashboard },
    {
      key: 'production',
      label: mode === 'rtw' ? 'Stock & POS' : 'Production',
      href: mode === 'rtw' ? ROUTES.stock : ROUTES.production,
    },
    ...(canSeeFinance
      ? [{ key: 'customers' as const, label: 'Customers', href: ROUTES.customers }]
      : []),
    ...(canSeeFinance
      ? [{ key: 'finance' as const, label: 'Finance', href: ROUTES.collections }]
      : []),
    ...(healthUnlocked
      ? [{ key: 'health' as const, label: 'Shop Health', href: ROUTES.health }]
      : []),
    ...(isOwner
      ? [{ key: 'storefront' as const, label: 'Storefront', href: ROUTES.portfolio }]
      : []),
    {
      key: 'settings',
      label: 'Settings',
      href: isOwner ? ROUTES.settings : ROUTES.settingsAccount,
    },
  ];

  const subTabs: SubTab[] = (() => {
    if (activeSection === 'production') {
      if (mode === 'rtw') {
        return [
          { label: 'Stock & POS', href: ROUTES.stock },
          { label: 'Calendar', href: ROUTES.calendar },
        ];
      }
      return [
        { label: 'Production Board', href: ROUTES.production },
        { label: 'Cutting Table', href: ROUTES.fabrics },
        { label: 'Calendar & Fittings', href: ROUTES.calendar },
        ...(isOwner && mode === 'hybrid' ? [{ label: 'Stock & POS', href: ROUTES.stock }] : []),
      ];
    }
    if (activeSection === 'finance' && canSeeFinance) {
      return [
        { label: 'Collections', href: ROUTES.collections },
        { label: 'Cash Book', href: ROUTES.reconciliation },
        { label: 'Reports', href: ROUTES.reports },
        ...(isOwner && mode !== 'rtw' ? [{ label: 'Quotes', href: ROUTES.quotes }] : []),
      ];
    }
    if (activeSection === 'storefront' && isOwner) {
      return [
        { label: 'My Portfolio', href: ROUTES.portfolio },
        { label: 'Lookbooks', href: ROUTES.catalogues },
        { label: 'Inventory', href: ROUTES.inventory },
        ...(mode !== 'rtw' ? [{ label: 'Styles', href: ROUTES.styles }] : []),
      ];
    }
    return [];
  })();

  const primaryCtaHref = mode === 'rtw' ? `${ROUTES.stock}?action=add` : ROUTES.orderNew;
  const primaryCtaLabel = mode === 'rtw' ? 'Add Stock' : 'New Order';

  return (
    <header className={styles.header} aria-label="Desktop workspace navigation">
      {/* Row 1: Brand, Workshop Context, Quick Actions, User Menu */}
      <div className={styles.topRow}>
        <div className={styles.topRowInner}>
          <div className={styles.leftCluster}>
            <Link href={ROUTES.dashboard} className={styles.brandLink} title={shopName}>
              <SeasonalLogoWrap size="sm">
                <BrandIcon alt="MyStitchBook" className={styles.brandLogo} />
              </SeasonalLogoWrap>
            </Link>
            <span className={styles.slash} aria-hidden="true">/</span>
            {isShopLoading ? (
              <span
                className={styles.shopNameSkeleton}
                role="status"
                aria-label="Loading workshop"
              />
            ) : (
              <Link href={ROUTES.dashboard} className={styles.shopTitle} title={shopName}>
                {shopName}
              </Link>
            )}
            {FEATURE_FLAGS.orgBranchMultiTenancy && isOwner && shops && shops.length > 1 && (
              <select
                className={styles.branchSelect}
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
            <OnlineIndicator className={styles.onlinePill} />
          </div>

          <div className={styles.rightCluster}>
            {FEATURE_FLAGS.aiWorkshopAssistant && !isAccountant && (
              <button
                type="button"
                className={styles.assistantBtn}
                onClick={() => openAssistant()}
                aria-label="Open Workshop Assistant"
              >
                <Symbol name="mic" size={15} />
                <span>Assistant</span>
                <kbd className={styles.kbdHint}>⌘K</kbd>
              </button>
            )}
            {!isAccountant && (
              <Link
                href={primaryCtaHref}
                prefetch={true}
                className={styles.primaryCta}
                onMouseEnter={() => router.prefetch(primaryCtaHref)}
              >
                <Symbol name="add" size={16} />
                <span>{primaryCtaLabel}</span>
              </Link>
            )}

            <Link
              href={ROUTES.notifications}
              prefetch={true}
              className={`${styles.iconBtn} ${matchesPath(ROUTES.notifications) ? styles.iconBtnActive : ''}`}
              aria-label="Notifications"
              title="Notifications"
            >
              <Symbol name="notifications" size={18} />
            </Link>

            <div className={styles.profileWrap} ref={menuRef}>
              <button
                type="button"
                className={`${styles.avatarBtn} ${shopLogoUrl ? styles.avatarBtnLogo : ''}`}
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-label="Account menu"
                aria-expanded={menuOpen}
              >
                {isShopLoading ? (
                  <span className={styles.avatarSkeleton} aria-hidden="true" />
                ) : shopLogoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={shopLogoUrl}
                    alt={shopName}
                    className={styles.avatarLogoImg}
                  />
                ) : (
                  initial
                )}
              </button>

              {menuOpen && (
                <div className={styles.dropdown} role="menu">
                  <div className={styles.dropdownHeader}>
                    <span className={styles.dropdownName}>{user?.name || user?.email || 'Team Member'}</span>
                    <span className={styles.dropdownRole}>{getStaffDisplayRole(user || {})}</span>
                  </div>
                  <div className={styles.dropdownDivider} />
                  <Link
                    href={ROUTES.settingsAccount}
                    className={styles.dropdownItem}
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                  >
                    <CustomNavIcon name="person" size={16} />
                    <span>Your Profile</span>
                  </Link>
                  {isOwner && (
                    <Link
                      href={ROUTES.settings}
                      className={styles.dropdownItem}
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                    >
                      <CustomNavIcon name="settings" size={16} />
                      <span>Workshop Settings</span>
                    </Link>
                  )}
                  <div className={styles.dropdownDivider} />
                  <button
                    type="button"
                    className={`${styles.dropdownItem} ${styles.dropdownDanger}`}
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      logout();
                    }}
                  >
                    <CustomNavIcon name="logout" size={16} />
                    <span>Log Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Clean Vercel-Style Top-Level Tab Bar */}
      <nav className={styles.tabRow} aria-label="Primary sections">
        <div className={styles.tabRowInner}>
          {topTabs.map((tab) => {
            const isActive = activeSection === tab.key;
            return (
              <Link
                key={tab.key}
                href={tab.href}
                prefetch={true}
                className={`${styles.tabLink} ${isActive ? styles.tabLinkActive : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onMouseEnter={() => router.prefetch(tab.href)}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Row 3: Contextual Sub-Navigation (Only shown for multi-page sections) */}
      {subTabs.length > 0 && (
        <nav className={styles.subRow} aria-label="Section pages">
          <div className={styles.subRowInner}>
            {subTabs.map((sub) => {
              const isSubActive = matchesPath(sub.href);
              return (
                <Link
                  key={sub.href}
                  href={sub.href}
                  prefetch={true}
                  className={`${styles.subLink} ${isSubActive ? styles.subLinkActive : ''}`}
                  aria-current={isSubActive ? 'page' : undefined}
                  onMouseEnter={() => router.prefetch(sub.href)}
                >
                  {sub.label}
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </header>
  );
}

