'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { NAV_ITEMS } from '@/lib/constants';
import { computeShopHealth } from '@/lib/shopHealth';
import CustomNavIcon from "@/components/ui/CustomNavIcon/CustomNavIcon";
import Avatar from '@/components/ui/Avatar/Avatar';
import styles from './BottomNav.module.css';

/** Must be a descendant of <Link> — useLinkStatus only reports the pending
 *  state of whichever Link it's nested inside. Highlighting on `pending`
 *  (not just the matched pathname) makes the tap feel instant instead of
 *  waiting for the route to actually finish committing.
 *
 *  `data-tour-id` lives on this div, not the parent <Link> — the Link
 *  has `display: contents` (.linkReset) so its own box collapses to
 *  nothing and generates no rect at all; AppTour's getBoundingClientRect
 *  needs the element that actually occupies space on screen. */
function NavItemContent({
  icon,
  label,
  isActive,
  tourId,
  hasActivity,
  isProfile,
  userAvatarUrl,
  userName,
}: {
  icon: string;
  label: string;
  isActive: boolean;
  tourId?: string;
  hasActivity?: boolean;
  isProfile?: boolean;
  userAvatarUrl?: string;
  userName?: string;
}) {
  const active = isActive;
  return (
    <div
      className={`${styles.item} ${active ? styles.active : ''} ${isProfile ? styles.profileItem : ''}`}
      data-tour-id={tourId}
      aria-label={label}
      title={label}
    >
      <div className={styles.iconWrapper}>
        {isProfile ? (
          <div className={`${styles.avatarWrapper} ${active ? styles.activeAvatar : ''}`}>
            <Avatar
              name={userName || 'Studio Master'}
              imageUrl={userAvatarUrl}
              size="xs"
              shape="circle"
              className={styles.navAvatar}
            />
          </div>
        ) : (
          <>
            <CustomNavIcon name={icon} fill={active} size={26} className={styles.icon} />
            {hasActivity && <div className={styles.activityDot} />}
          </>
        )}
      </div>
    </div>
  );
}

export default function BottomNav() {
  const pathname = usePathname();
  const { user, isOwner, loading } = useAuth();
  const { currentShop, isLoaded, orders, customers } = useData();
  const [isCompact, setIsCompact] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [optimisticPath, setOptimisticPath] = useState<string | null>(null);
  const isCompactRef = useRef(false);
  const lastScrollY = useRef(0);

  const healthSummary = useMemo(
    () => (isOwner ? computeShopHealth(orders, customers) : null),
    [isOwner, orders, customers]
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  // Clear optimistic active state whenever the route successfully commits
  useEffect(() => {
    setOptimisticPath(null);
  }, [pathname]);

  useEffect(() => {
    let mainEl: HTMLElement | null = document.querySelector('main');

    const handleScroll = () => {
      if (!mainEl || !mainEl.isConnected) {
        mainEl = document.querySelector('main');
      }
      const mainScroll = mainEl ? mainEl.scrollTop : 0;
      const winScroll = window.scrollY || document.documentElement.scrollTop || 0;
      const currentY = Math.max(mainScroll, winScroll);
      const delta = currentY - lastScrollY.current;

      // Near top of page: always expand
      if (currentY < 15) {
        if (isCompactRef.current) {
          isCompactRef.current = false;
          setIsCompact(false);
        }
      } else if (delta > 6) {
        // Immediate scale down when scrolling down
        if (!isCompactRef.current) {
          isCompactRef.current = true;
          setIsCompact(true);
        }
      } else if (delta < -3) {
        // Instant spring back up when scrolling up
        if (isCompactRef.current) {
          isCompactRef.current = false;
          setIsCompact(false);
        }
      }

      lastScrollY.current = currentY;
    };

    if (mainEl) {
      mainEl.addEventListener('scroll', handleScroll, { passive: true });
    }
    window.addEventListener('scroll', handleScroll, { passive: true, capture: true });

    // Reset state on navigation
    isCompactRef.current = false;
    setIsCompact(false);
    lastScrollY.current = Math.max(mainEl ? mainEl.scrollTop : 0, window.scrollY || 0);

    return () => {
      if (mainEl) {
        mainEl.removeEventListener('scroll', handleScroll);
      }
      window.removeEventListener('scroll', handleScroll, { capture: true });
    };
  }, [pathname]);

  const handleRestore = () => {
    if (isCompactRef.current) {
      isCompactRef.current = false;
      setIsCompact(false);
    }
  };

  // Owner-only items (e.g. Customers) depend on `isOwner`, which starts
  // false until the profile finishes loading — rendering before then would
  // show a shorter nav that visibly grows/shifts once the real role
  // resolves. Waiting the extra beat for a stable, correct-on-first-paint
  // nav reads far better than items jumping sideways under the user's thumb.
  if (loading || !isLoaded) return null;

  const visibleItems = NAV_ITEMS.filter((item) => {
    const mode = currentShop?.businessMode || 'bespoke';
    if (item.hideFromBottomNav) return false;
    if (item.hideFromBottomNavModes?.includes(mode)) return false;
    if (item.ownerOnly && !isOwner) return false;
    if (item.requiresHealthData && !healthSummary?.unlocked) return false;
    if (mode === 'bespoke' && item.rtwOnly) return false;
    if (mode === 'rtw' && item.bespokeOnly) return false;
    return true;
  });

  const navElement = (
    <nav
      className={`${styles.nav} ${isCompact ? styles.navCompact : ''}`}
      aria-label="Bottom Navigation"
      onPointerDown={handleRestore}
      onTouchStart={handleRestore}
      onClick={handleRestore}
      onMouseEnter={handleRestore}
    >
      {visibleItems.map((item) => {
        const itemPath = item.href.split('?')[0];
        const isCurrentRoute = pathname === itemPath || (itemPath !== '/dashboard' && pathname.startsWith(itemPath + '/'));
        const isActive = optimisticPath !== null ? optimisticPath === itemPath : isCurrentRoute;
        const isProfile = item.href === '/settings';

        const handleItemPointerDown = () => {
          handleRestore();
          if (isCurrentRoute) return;
          if (optimisticPath !== itemPath) {
            setOptimisticPath(itemPath);
            if (typeof window !== 'undefined' && 'vibrate' in navigator) {
              try {
                navigator.vibrate(8);
              } catch { }
            }
          }
        };

        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={true}
            className={styles.linkReset}
            aria-label={item.label}
            onPointerDown={handleItemPointerDown}
            onClick={(e) => {
              if (isCurrentRoute) {
                e.preventDefault();
                return;
              }
              handleRestore();
            }}
          >
            <NavItemContent
              icon={item.icon}
              label={item.label}
              isActive={isActive}
              tourId={item.tourId}
              hasActivity={
                item.label === 'Production' ||
                (item.href === '/health' && Boolean(healthSummary?.hasUrgentLeak))
              }
              isProfile={isProfile}
              userAvatarUrl={user?.avatarUrl}
              userName={user?.name}
            />
          </Link>
        );
      })}
    </nav>
  );

  // Portal directly onto document.body so no ancestor overflow-x: clip or
  // transform can ever break position: fixed pinning on iOS Safari / mobile Chrome.
  if (mounted && typeof document !== 'undefined') {
    return createPortal(navElement, document.body);
  }
  return navElement;
}

