'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ROUTES } from '@/lib/routes';
import { ToastProvider } from '@/contexts/ToastContext';
import Symbol from '@/components/ui/Symbol/Symbol';
import AdminNavLink from './AdminNavLink';
import AdminThemeToggle from './AdminThemeToggle';
import AdminXpToggle from './AdminXpToggle';
import styles from './layout.module.css';

export interface AdminNavGroup {
  label: string;
  items: { href: string; label: string; icon: string }[];
}

export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    label: 'Core Operations',
    items: [
      { href: ROUTES.admin, label: 'Overview', icon: 'dashboard' },
      { href: `${ROUTES.admin}/organizations`, label: 'Tailor Shops', icon: 'store' },
      { href: `${ROUTES.admin}/active-users`, label: 'Live Engagement', icon: 'monitoring' },
      { href: ROUTES.adminBroadcasts, label: 'Broadcast Center', icon: 'campaign' },
    ],
  },
  {
    label: 'Growth & Governance',
    items: [
      { href: `${ROUTES.admin}/affiliates`, label: 'Partner Network', icon: 'handshake' },
      { href: `${ROUTES.admin}/activity`, label: 'Audit Trail', icon: 'history' },
      { href: ROUTES.adminSettings, label: 'Platform Settings', icon: 'settings' },
    ],
  },
];

interface AdminShellClientProps {
  adminName: string;
  adminEmail: string;
  xpPluggedIn: boolean;
  envLabel?: string;
  children: ReactNode;
}

export default function AdminShellClient({
  adminName,
  adminEmail,
  xpPluggedIn,
  envLabel = 'DEV / STAGING',
  children,
}: AdminShellClientProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();

  // Close mobile drawer automatically on route change
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // Close drawer on Escape key and prevent background scroll while open
  useEffect(() => {
    if (!drawerOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [drawerOpen]);

  const avatarInitial = (adminName || adminEmail || 'A')[0].toUpperCase();

  return (
    <ToastProvider>
      <div className={styles.shell}>
      {/* ── Top Navigation Header (Desktop + Compact Mobile) ── */}
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.headerLeft}>
            <button
              type="button"
              className={styles.mobileMenuBtn}
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              aria-controls="admin-mobile-drawer"
            >
              <Symbol name="menu" size={20} />
            </button>

            <Link href={ROUTES.admin} className={styles.brandLink}>
              <div className={styles.brandBadge}>
                <Symbol name="verified" size={16} />
              </div>
              <div className={styles.brandTextGroup}>
                <span className={styles.brandTitle}>MyStitchBook</span>
                <span className={styles.brandSubtitle}>Control Tower</span>
              </div>
            </Link>

            <span className={styles.envTag}>{envLabel}</span>
          </div>

          <div className={styles.headerRight}>
            <div className={styles.desktopUtilities}>
              <AdminXpToggle initialEnabled={xpPluggedIn} />
              <AdminThemeToggle />
              <Link href={ROUTES.dashboard} className={styles.openShopBtn}>
                <Symbol name="arrow_back" size={14} />
                <span>Open Tailor App</span>
              </Link>
            </div>

            <div className={styles.adminProfile}>
              <div className={styles.adminAvatar} aria-hidden="true">
                {avatarInitial}
              </div>
              <div className={styles.adminMeta}>
                <span className={styles.adminName}>{adminName || 'Platform Admin'}</span>
                <span className={styles.adminEmail}>{adminEmail}</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* ── Mobile Slide-Out Navigation Drawer (< 1024px) ── */}
      {drawerOpen && (
        <div className={styles.drawerRoot} role="dialog" aria-modal="true" aria-label="Admin navigation" id="admin-mobile-drawer">
          <button
            type="button"
            className={styles.drawerBackdrop}
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation menu"
          />
          <aside className={styles.drawerPanel}>
            <div className={styles.drawerHeader}>
              <div className={styles.brandLink}>
                <div className={styles.brandBadge}>
                  <Symbol name="verified" size={16} />
                </div>
                <div className={styles.brandTextGroup}>
                  <span className={styles.brandTitle}>MyStitchBook</span>
                  <span className={styles.brandSubtitle}>Control Tower</span>
                </div>
              </div>
              <button
                type="button"
                className={styles.drawerCloseBtn}
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
              >
                <Symbol name="close" size={18} />
              </button>
            </div>

            <div className={styles.drawerBody}>
              {ADMIN_NAV_GROUPS.map((group) => (
                <div key={group.label} className={styles.drawerGroup}>
                  <span className={styles.drawerSectionLabel}>{group.label}</span>
                  <div className={styles.drawerNavStack}>
                    {group.items.map((item) => (
                      <AdminNavLink
                        key={item.href}
                        href={item.href}
                        label={item.label}
                        icon={item.icon}
                        onClick={() => setDrawerOpen(false)}
                      />
                    ))}
                  </div>
                </div>
              ))}

              <div className={styles.drawerUtilities}>
                <span className={styles.drawerSectionLabel}>Quick Controls</span>
                <div className={styles.drawerUtilityRow}>
                  <AdminXpToggle initialEnabled={xpPluggedIn} />
                  <AdminThemeToggle />
                </div>
                <Link
                  href={ROUTES.dashboard}
                  className={styles.drawerOpenShopBtn}
                  onClick={() => setDrawerOpen(false)}
                >
                  <Symbol name="arrow_back" size={15} />
                  <span>Open Tailor App</span>
                </Link>
              </div>
            </div>

            <div className={styles.drawerFooter}>
              <div className={styles.drawerAdminCard}>
                <div className={styles.adminAvatar} aria-hidden="true">
                  {avatarInitial}
                </div>
                <div className={styles.drawerAdminInfo}>
                  <span className={styles.adminName}>{adminName || 'Platform Admin'}</span>
                  <span className={styles.adminEmail}>{adminEmail}</span>
                </div>
              </div>
              <div className={styles.versionPill}>
                <span className={styles.statusDot} />
                <span>Control Tower v2.4 · {envLabel}</span>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* ── Body: Desktop Sticky Sidebar + Responsive Main Workspace ── */}
      <div className={styles.body}>
        <nav className={styles.sidebar} aria-label="Admin navigation">
          <div className={styles.sidebarGroups}>
            {ADMIN_NAV_GROUPS.map((group) => (
              <div key={group.label} className={styles.sidebarGroup}>
                <span className={styles.sidebarSectionLabel}>{group.label}</span>
                <div className={styles.navStack}>
                  {group.items.map((item) => (
                    <AdminNavLink
                      key={item.href}
                      href={item.href}
                      label={item.label}
                      icon={item.icon}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className={styles.sidebarFooter}>
            <div className={styles.versionPill}>
              <span className={styles.statusDot} />
              <span>Engine v2.4 · Ready</span>
            </div>
          </div>
        </nav>

        <main className={styles.main}>
          <div className={styles.mainInner}>{children}</div>
        </main>
      </div>
    </div>
    </ToastProvider>
  );
}

