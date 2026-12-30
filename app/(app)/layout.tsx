'use client';

import { useState, useEffect, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

import { useAuth } from '@/contexts/AuthContext';
import { ROUTES } from '@/lib/routes';
import { DataProvider, useData } from '@/contexts/DataContext';
import { SidebarProvider, useSidebar } from '@/contexts/SidebarContext';
import { AssistantProvider, useAssistant } from '@/contexts/AssistantContext';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import WorkshopAssistantDrawer from '@/components/ai/WorkshopAssistantDrawer';
import { useTheme, syncThemeColor } from '@/contexts/ThemeContext';
import BottomNav from '@/components/layout/BottomNav/BottomNav';
import FAB from '@/components/ui/FAB/FAB';
import SidebarMenu from '@/components/layout/SidebarMenu/SidebarMenu';
import DesktopTopNav from '@/components/layout/DesktopTopNav/DesktopTopNav';
import LogoutOverlay from '@/components/layout/LogoutOverlay/LogoutOverlay';
import InstallPrompt from '@/components/pwa/InstallPrompt/InstallPrompt';
import NotificationPrompt from '@/components/notifications/NotificationPrompt/NotificationPrompt';
import DesktopGate from '@/components/DesktopGate/DesktopGate';
import Symbol from '@/components/ui/Symbol/Symbol';
import CraftSpark from '@/components/ui/CraftSpark/CraftSpark';
import BadgeCelebrationModal from '@/components/gamification/BadgeCelebrationModal/BadgeCelebrationModal';
import OfflineSyncManager from '@/components/pwa/OfflineSyncManager/OfflineSyncManager';
import NavigationGuard from '@/components/layout/NavigationGuard/NavigationGuard';
import DeactivatedStaffScreen from '@/components/layout/DeactivatedStaffScreen/DeactivatedStaffScreen';
import {
  SubscriptionExpiryScreen,
  SubscriptionPastDueBanner,
  useSubscriptionExpiryGate,
} from '@/components/layout/SubscriptionNotice/SubscriptionNotice';
import styles from './layout.module.css';

/** Plays the 360ms entrance animation, then drops it entirely (not just
 *  the class — the whole animation) once it finishes. `animation-fill-mode:
 *  both` keeps a CSS animation "current" indefinitely once played, and any
 *  element with a current transform animation gets a fixed-position
 *  containing block — even at an identity transform, even resolved to
 *  `none` — for as long as that animation is still considered active. The
 *  only real fix is to stop applying the animation once it's done, which is
 *  what settling into `.pageSettled` (no animation, no transform at all)
 *  does; without this, any `position: fixed` element a page renders itself
 *  (e.g. the order detail page's WhatsApp shortcut) stays permanently
 *  unpinned from the viewport. */
const KEEP_ALIVE_TAB_PATHS = new Set<string>([
  ROUTES.dashboard,
  ROUTES.production,
  ROUTES.customers,
  ROUTES.calendar,
  ROUTES.settings,
]);

function PageEnter({ children }: { children: ReactNode }) {
  const [settled, setSettled] = useState(false);
  return (
    <div
      className={settled ? styles.pageSettled : styles.pageEnter}
      onAnimationEnd={() => setSettled(true)}
    >
      {children}
    </div>
  );
}

function AppLayoutContent({ children }: { children: ReactNode }) {
  const { isMenuOpen, setMenuOpen, isCollapsed } = useSidebar();
  const { openAssistant } = useAssistant();
  const pathname = usePathname();
  const router = useRouter();
  const { user, needsOnboarding, loading: authLoading, isLoggingOut } = useAuth();
  const { preference } = useTheme();
  const { currentShop } = useData();
  const isRtw = currentShop?.businessMode === 'rtw';
  const expiryGate = useSubscriptionExpiryGate();

  // The new-client wizard is a focused, transactional flow — global nav
  // and the create-FAB get out of its way (it brings its own action bar).
  const isTransactional = pathname === '/orders/new';
  const isDashboard = pathname === '/' || pathname === '/dashboard';
  const isKeepAliveTab = KEEP_ALIVE_TAB_PATHS.has(pathname);

  // WhatsApp-style Keep-Alive tab cache: once a primary bottom-nav tab is visited,
  // keep it mounted and toggle visibility instead of destroying/rebuilding the DOM
  // on every switch. Flushed automatically whenever the active user changes.
  const cachedTabsRef = useRef<Map<string, ReactNode>>(new Map());
  const cachedTabsOwnerRef = useRef<string | null>(null);
  const currentUid = user?.uid ?? null;
  if (cachedTabsOwnerRef.current !== currentUid) {
    cachedTabsRef.current.clear();
    cachedTabsOwnerRef.current = currentUid;
  }
  if (isKeepAliveTab) {
    cachedTabsRef.current.set(pathname, children);
  }
  const cachedTabEntries = Array.from(cachedTabsRef.current.entries());
  // The FAB creates orders/customers — not a relevant action on Settings
  // (it would float over the Register Employee form), on the Dashboard
  // (which already has its own primary New Order button), or on an order's own
  // page, which has its floating WhatsApp shortcut in the same spot.
  // The in-app portfolio preview also skips it, as the portfolio has its
  // own WhatsApp FAB in that corner.
  const showFab = !pathname.startsWith('/settings') && !pathname.startsWith('/portfolio') && !pathname.startsWith('/calendar') && !/^\/production\/./.test(pathname) && !isTransactional && !isDashboard;

  // Prefetch critical creation route so tapping the FAB opens immediately
  useEffect(() => {
    if (isRtw) {
      router.prefetch(`${ROUTES.stock}?action=add`);
    } else {
      router.prefetch(ROUTES.orderNew);
    }
  }, [isRtw, router]);

  // First-time Google sign-in: a real Supabase session exists but no shop/
  // profile yet (OAuth gave no chance to ask for a shop name up front).
  useEffect(() => {
    if (!authLoading && needsOnboarding) {
      router.replace(ROUTES.onboarding);
    }
  }, [authLoading, needsOnboarding, router]);

  // Heartbeat tracking for workshop presence
  // Throttled to at most once every 15 minutes per active session to save serverless CPU
  useEffect(() => {
    if (authLoading || needsOnboarding) return;

    const ping = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (typeof window === 'undefined') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const now = Date.now();
      const lastPing = parseInt(sessionStorage.getItem('mtb_last_heartbeat') || '0', 10);
      if (now - lastPing < 15 * 60 * 1000) return;
      sessionStorage.setItem('mtb_last_heartbeat', String(now));
      // Fire-and-forget
      fetch('/api/heartbeat', { method: 'POST' }).catch(() => {});
    };

    ping();
    const id = setInterval(ping, 15 * 60 * 1000);
    return () => clearInterval(id);
  }, [authLoading, needsOnboarding]);

  useEffect(() => {
    syncThemeColor(preference, isMenuOpen);
  }, [isMenuOpen, preference]);

  if (isLoggingOut) {
    return <LogoutOverlay />;
  }

  // Render nothing while the onboarding redirect is in flight — otherwise
  // the page's own children (e.g. the dashboard) mount and fetch data for a
  // frame before router.replace(ROUTES.onboarding) above takes effect, flashing
  // a skeleton the user will never actually get to use.
  if (!authLoading && needsOnboarding) {
    return null;
  }

  // Lock out deactivated non-owner team members immediately and offer a
  // one-tap path to open their own workshop with the same email & password.
  if (!authLoading && user && user.active === false && user.role !== 'OrgAdmin') {
    return <DeactivatedStaffScreen shopName={currentShop?.name} />;
  }

  // Explicitly notify the workshop when a paid plan, trial, or pause has ended
  // before falling back to the Free tier so nothing happens silently.
  if (expiryGate.shouldBlock && expiryGate.notice.kind === 'expired') {
    return (
      <SubscriptionExpiryScreen
        notice={expiryGate.notice}
        shopName={expiryGate.shopName}
        isOwner={expiryGate.isOwner}
        onContinueFree={expiryGate.handleContinueFree}
        onRenew={expiryGate.handleRenew}
        onCheckAgain={expiryGate.handleCheckAgain}
        onLogout={expiryGate.handleLogout}
      />
    );
  }

  return (
    <div className={`${styles.outerWrapper} ${isCollapsed ? styles.sidebarCollapsed : ''}`}>
      {/* 1. Fixed sidebar menu sitting behind the appShell */}
      <SidebarMenu />

      {/* 2. Middle offset card to give layered 3D depth */}
      <div className={`${styles.depthLayer} ${isMenuOpen ? styles.menuOpen : ''}`} />

      {/* 3. Main app Shell (scales down and pushes right when menu is open) */}
      <div
        className={`${styles.appShell} ${isMenuOpen ? styles.menuOpen : ''} ${isCollapsed ? styles.sidebarCollapsed : ''}`}
      >
        {/* Vercel-style Desktop Top Navigation (strictly hidden below 1024px) */}
        <DesktopTopNav />
        <SubscriptionPastDueBanner />
        <main className={`${styles.main} ${isTransactional ? styles.mainTransactional : ''}`}>
          {cachedTabEntries.map(([tabPath, tabNode]) => {
            const isActiveTab = tabPath === pathname;
            return (
              <div
                key={tabPath}
                style={{
                  display: isActiveTab ? 'flex' : 'none',
                  flexDirection: 'column',
                  flex: 1,
                  minHeight: '100%',
                  width: '100%',
                }}
                aria-hidden={!isActiveTab}
              >
                {tabNode}
              </div>
            );
          })}
          {!isKeepAliveTab && <PageEnter key={pathname}>{children}</PageEnter>}
        </main>
        {/* Sits on top of the shrunk page while the menu is open, so a tap
           anywhere just restores the view — it must intercept the click
           before it ever reaches a real button/link underneath, not just
           react to it after the fact (an onClick on .appShell itself would
           fire during bubbling, by which point the actual element tapped
           has already run its own handler). */}
        {isMenuOpen && (
          <div
            className={styles.menuOpenOverlay}
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
          />
        )}
      </div>

      {/* Fixed UI lives outside .appShell on purpose — .appShell gets a real
          `transform` whenever the sidebar opens (the scale/translate "depth
          card" effect), and once a `position: fixed` element has ever sat
          inside a transformed ancestor, some mobile browsers permanently
          mis-associate its containing block — it can stop tracking the
          real viewport during scroll until something forces a reflow
          (e.g. reopening the sidebar), which is exactly the "bottom nav
          disappears until I open the sidebar again" bug this fixes. */}
      {/* Create Action Menu — opened by the FAB on mobile, or by the
          equivalent button in SidebarMenu on desktop (see SidebarContext). */}
      {!isMenuOpen && showFab && (
        <FAB
          onClick={() => {
            if (isRtw) {
              router.push(`${ROUTES.stock}?action=add`);
            } else {
              router.push(ROUTES.orderNew);
            }
          }}
          onAssistantClick={
            FEATURE_FLAGS.aiWorkshopAssistant ? () => openAssistant() : undefined
          }
          icon={<Symbol name="add" />}
          label={isRtw ? 'Add Garment' : 'New Order'}
          tourId="fab"
        />
      )}
      {!isMenuOpen && !isTransactional && <BottomNav />}
      {!isMenuOpen && <InstallPrompt />}
      {!isMenuOpen && !isTransactional && <NotificationPrompt />}
      <WorkshopAssistantDrawer />
      <CraftSpark />
      {/* Badge celebration feature suspended until public rollout */}
      {/* <BadgeCelebrationModal /> */}
      <OfflineSyncManager />
      <NavigationGuard />
    </div>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <DataProvider>
      <SidebarProvider>
        <AssistantProvider>
          {/* Scoped here (not the root layout) — this mobile-only gate must
             never block the public marketing site, auth pages, or customer-
             facing public pages, only the actual in-app screens this
             mobile-first UI was built for. */}
          {/* TEMP: DesktopGate disabled locally to build/audit desktop views — restore before ship */}
          {/* <DesktopGate /> */}
          <AppLayoutContent>{children}</AppLayoutContent>
        </AssistantProvider>
      </SidebarProvider>
    </DataProvider>
  );
}
