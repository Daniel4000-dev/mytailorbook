'use client';

import { Suspense, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import { PREMIUM_STATUSES } from '@/lib/subscription';
import { useData } from '@/contexts/DataContext';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, type ThemePreference } from '@/contexts/ThemeContext';
import Symbol from '@/components/ui/Symbol/Symbol';
import Avatar from '@/components/ui/Avatar/Avatar';
import ConfirmDialog from '@/components/ui/ConfirmDialog/ConfirmDialog';
import InviteColleaguesModal from '@/components/ui/InviteColleaguesModal/InviteColleaguesModal';
import styles from './layout.module.css';

interface SettingsNavItem {
  href: string;
  icon: string;
  label: string;
  description: string;
  group: 'workshop' | 'operations' | 'account';
  keywords: string[];
  rtwOnly?: boolean;
  ownerOnly?: boolean;
}

const NAV_ITEMS: SettingsNavItem[] = [
  {
    href: '/settings/studio',
    icon: 'storefront',
    label: 'Your Studio',
    description: 'Workshop identity, currency, bank settlement details, social links, and daily capacity.',
    group: 'workshop',
    keywords: ['studio', 'shop', 'name', 'logo', 'currency', 'bank', 'account', 'social', 'instagram', 'tiktok', 'address', 'phone', 'capacity', 'vacation'],
    ownerOnly: true,
  },
  {
    href: '/settings/styles',
    icon: 'checkroom',
    label: 'Garment Styles',
    description: 'Manage custom garment templates, default measurement points, and base pricing.',
    group: 'workshop',
    keywords: ['styles', 'garment', 'catalog', 'senator', 'agbada', 'kaftan', 'gown', 'measurements', 'price', 'templates'],
    ownerOnly: true,
  },
  {
    href: '/settings/messages',
    icon: 'forum',
    label: 'Messages & Templates',
    description: 'Customize WhatsApp stage progress messages, tracking link defaults, and client notices.',
    group: 'workshop',
    keywords: ['messages', 'whatsapp', 'sms', 'templates', 'notifications', 'tracking', 'reminders'],
    ownerOnly: true,
  },
  {
    href: '/settings/portfolio',
    icon: 'photo_library',
    label: 'Public Portfolio',
    description: 'Curate finished outfit galleries, angles, and story showcases for your storefront.',
    group: 'workshop',
    keywords: ['portfolio', 'lookbook', 'gallery', 'photos', 'storefront', 'showcase'],
    ownerOnly: true,
  },
  {
    href: '/settings/size-charts',
    icon: 'straighten',
    label: 'Size Charts',
    description: 'Standardized garment sizing matrices and brand grading for ready-to-wear stock.',
    group: 'workshop',
    keywords: ['size', 'charts', 'rtw', 'grading', 'matrix', 'standard'],
    rtwOnly: true,
    ownerOnly: true,
  },
  {
    href: '/settings/staff',
    icon: 'group',
    label: 'Your Team',
    description: 'Add cutters, tailors, and finishers, manage roles, and run team piece-rate payroll.',
    group: 'operations',
    keywords: ['team', 'staff', 'cutter', 'tailor', 'finisher', 'payroll', 'salary', 'roles', 'permissions'],
    ownerOnly: true,
  },
  ...(FEATURE_FLAGS.financialReporting
    ? [
        {
          href: '/settings/reports',
          icon: 'bar_chart',
          label: 'Financials',
          description: 'Configure automated weekly executive summaries and custom report schedules.',
          group: 'operations' as const,
          keywords: ['financials', 'reports', 'revenue', 'expenses', 'summary', 'weekly'],
          ownerOnly: true,
        },
      ]
    : []),
  ...(FEATURE_FLAGS.auditLog
    ? [
        {
          href: '/settings/activity',
          icon: 'history',
          label: 'Security & Activity',
          description: 'Review the workshop audit trail of order updates, stage moves, and deletions.',
          group: 'operations' as const,
          keywords: ['security', 'activity', 'audit', 'log', 'history', 'deletions'],
          ownerOnly: true,
        },
      ]
    : []),
  {
    href: '/settings/billing',
    icon: 'workspace_premium',
    label: 'Billing & Subscription',
    description: 'Manage your workshop plan, trial status, invoices, and payment methods.',
    group: 'account',
    keywords: ['billing', 'subscription', 'plan', 'pro', 'upgrade', 'invoice', 'trial', 'payment'],
    ownerOnly: true,
  },
  {
    href: '/settings/account',
    icon: 'person',
    label: 'Account & Login',
    description: 'Update your personal profile photo, email address, password, and login credentials.',
    group: 'account',
    keywords: ['account', 'login', 'profile', 'photo', 'email', 'password', 'credentials', 'delete'],
  },
];

const GROUP_LABELS: Record<'workshop' | 'operations' | 'account', string> = {
  workshop: 'Workshop',
  operations: 'Team & Operations',
  account: 'Account & Billing',
};

const THEME_OPTIONS: { value: ThemePreference; label: string; icon: string }[] = [
  { value: 'light', label: 'Light', icon: 'light_mode' },
  { value: 'dark', label: 'Dark', icon: 'dark_mode' },
  { value: 'system', label: 'Auto', icon: 'smartphone' },
];

export default function SettingsLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { currentShop, staffMembers } = useData();
  const { user, logout, isOwner } = useAuth();
  const { preference, setPreference } = useTheme();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');

  const mode = currentShop?.businessMode || 'bespoke';
  const activeStaffCount = useMemo(
    () => (staffMembers || []).filter((s) => s.active !== false).length,
    [staffMembers]
  );

  const visibleItems = useMemo(() => {
    return NAV_ITEMS.filter((item) => {
      if (item.rtwOnly && mode === 'bespoke') return false;
      if (!isOwner && item.ownerOnly) return false;
      return true;
    });
  }, [mode, isOwner]);

  const filteredItems = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return visibleItems;
    return visibleItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keywords.some((kw) => kw.includes(q))
    );
  }, [visibleItems, filterQuery]);

  const groupedItems = useMemo(() => {
    const order: Array<'workshop' | 'operations' | 'account'> = ['workshop', 'operations', 'account'];
    return order
      .map((group) => ({
        group,
        label: GROUP_LABELS[group],
        items: filteredItems.filter((i) => i.group === group),
      }))
      .filter((section) => section.items.length > 0);
  }, [filteredItems]);

  const activeItem = useMemo(
    () =>
      visibleItems.find(
        (item) => pathname === item.href || pathname.startsWith(item.href + '/')
      ) || null,
    [visibleItems, pathname]
  );

  const isPro = Boolean(currentShop && PREMIUM_STATUSES.includes(currentShop.subscriptionStatus));
  const isTrial = currentShop?.subscriptionStatus === 'trialing';
  const planLabel = isTrial ? 'Trial' : isPro ? 'Pro' : 'Free';

  return (
    <div className={styles.shell}>
      {/* Desktop-Only Executive Settings Sidebar (>= 1024px, CSS-gated for zero flash) */}
      <aside className={styles.desktopSidebar} aria-label="Settings navigation">
        {/* Workshop Identity Card */}
        <div className={styles.identityCard}>
          <div className={styles.identityTop}>
            <div className={styles.identityAvatar}>
              {isOwner && currentShop?.logoUrl ? (
                <Image
                  src={currentShop.logoUrl}
                  alt={currentShop.name || 'Workshop'}
                  width={40}
                  height={40}
                  className={styles.identityLogoImg}
                  unoptimized
                />
              ) : (
                <Avatar
                  name={(isOwner ? currentShop?.name : user?.name) || 'Workshop'}
                  imageUrl={!isOwner ? user?.avatarUrl : undefined}
                  size="sm"
                  shape="squircle"
                />
              )}
            </div>
            <div className={styles.identityInfo}>
              <div className={styles.identityNameRow}>
                <span className={styles.identityName}>
                  {(isOwner ? currentShop?.name : user?.name) || 'My Workshop'}
                </span>
                {isOwner && (
                  <span className={`${styles.planBadge} ${isPro ? styles.planBadgePro : ''}`}>
                    {planLabel}
                  </span>
                )}
              </div>
              <span className={styles.identitySub}>
                {isOwner && currentShop?.slug
                  ? `@${currentShop.slug}`
                  : user?.email || 'Workshop Account'}
              </span>
            </div>
          </div>

          {isOwner && currentShop?.slug && (
            <Link
              href={`/studio/${currentShop.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.storefrontLink}
            >
              <Symbol name="storefront" size={14} />
              <span>View Storefront</span>
              <Symbol name="open_in_new" size={13} className={styles.storefrontExtIcon} />
            </Link>
          )}
        </div>

        {/* Option C: Instant Keyword Filter */}
        {visibleItems.length > 2 && (
          <div className={styles.filterBox}>
            <Symbol name="search" size={15} className={styles.filterIcon} />
            <input
              type="text"
              className={styles.filterInput}
              placeholder="Find a setting…"
              aria-label="Find a setting"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
            />
            {filterQuery && (
              <button
                type="button"
                className={styles.filterClearBtn}
                onClick={() => setFilterQuery('')}
                aria-label="Clear settings filter"
              >
                <Symbol name="close" size={14} />
              </button>
            )}
          </div>
        )}

        {/* Grouped Navigation */}
        <nav className={styles.navGroups}>
          {groupedItems.length === 0 ? (
            <div className={styles.emptyFilter}>
              <span>No settings match &ldquo;{filterQuery.trim()}&rdquo;</span>
              <button
                type="button"
                className={styles.emptyFilterReset}
                onClick={() => setFilterQuery('')}
              >
                Clear search
              </button>
            </div>
          ) : (
            groupedItems.map((section) => (
              <div key={section.group} className={styles.navGroup}>
                <span className={styles.navGroupLabel}>{section.label}</span>
                {section.items.map((item) => {
                  const isActive =
                    pathname === item.href || pathname.startsWith(item.href + '/');
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`${styles.navItem} ${isActive ? styles.navItemActive : ''}`}
                    >
                      <Symbol name={item.icon} size={18} className={styles.navIcon} />
                      <span className={styles.navItemLabel}>{item.label}</span>
                      {item.href === '/settings/staff' && activeStaffCount > 0 && (
                        <span className={styles.navCountBadge}>{activeStaffCount}</span>
                      )}
                    </Link>
                  );
                })}
              </div>
            ))
          )}
        </nav>

        {/* Sidebar Footer: Appearance Switcher + Invite + Log Out */}
        <div className={styles.navFooter}>
          <div className={styles.themeSwitcher} role="radiogroup" aria-label="Appearance theme">
            {THEME_OPTIONS.map((opt) => {
              const active = preference === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`${styles.themeBtn} ${active ? styles.themeBtnActive : ''}`}
                  onClick={() => setPreference(opt.value)}
                  title={`Theme: ${opt.label}`}
                >
                  <Symbol name={opt.icon} size={14} />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {isOwner && (
            <button
              type="button"
              className={styles.inviteBtn}
              onClick={() => setInviteModalOpen(true)}
            >
              <Symbol name="group_add" size={18} className={styles.inviteIcon} />
              <span>Invite Colleagues</span>
            </button>
          )}
          <button
            type="button"
            className={styles.logoutBtn}
            onClick={() => setShowLogoutConfirm(true)}
          >
            <Symbol name="logout" size={18} className={styles.logoutIcon} />
            <span>Log Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Pane (transparent wrapper on mobile, clean aligned pane on desktop) */}
      <div className={styles.content}>
        {activeItem && (
          <header className={styles.desktopSectionHeader}>
            <h1 className={styles.desktopSectionTitle}>{activeItem.label}</h1>
            <p className={styles.desktopSectionSubtitle}>{activeItem.description}</p>
          </header>
        )}
        <div className={styles.contentInner}>
          <Suspense fallback={null}>{children}</Suspense>
        </div>
      </div>

      <InviteColleaguesModal
        isOpen={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        referralCode={currentShop?.referralCode}
        shopName={currentShop?.name}
        shopSlug={currentShop?.slug}
      />

      <ConfirmDialog
        isOpen={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={logout}
        title="Log out of MyStitchBook?"
        description="You will need to sign in again to access your workshop and records."
        confirmLabel="Log Out"
        destructive
      />
    </div>
  );
}
