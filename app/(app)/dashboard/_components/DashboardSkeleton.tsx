import DesktopDashboardSkeleton from './desktop/DashboardSkeleton';
import MobileDashboardSkeleton from './mobile/DashboardSkeleton';
import styles from './DashboardSkeleton.module.css';

// Uses pure CSS media queries (>= 1024px) instead of JS `useIsDesktop()` so
// desktop paints the desktop Bento skeleton on the very first SSR byte without
// ever flashing the mobile skeleton before hydration.
export default function DashboardSkeleton() {
  return (
    <>
      <div className={styles.desktopOnly}>
        <DesktopDashboardSkeleton />
      </div>
      <div className={styles.mobileOnly}>
        <MobileDashboardSkeleton />
      </div>
    </>
  );
}
