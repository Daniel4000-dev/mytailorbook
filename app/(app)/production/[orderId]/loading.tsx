import PageLayout from '@/components/layout/PageLayout/PageLayout';
import TopBar from '@/components/layout/TopBar/TopBar';
import Skeleton from '@/components/ui/Skeleton/Skeleton';
import styles from './page.module.css';

/** Route-level fallback — CSS-gated so desktop (>= 1024px) immediately renders
 *  the 1360px 2-column Order Workspace skeleton while mobile (< 1024px) keeps
 *  its native stacked skeleton untouched. */
export default function OrderDetailLoading() {
  return (
    <PageLayout
      header={
        <div className={styles.mobileHeaderOnly}>
          <TopBar title="Order Details" showBack />
        </div>
      }
    >
      <div className={styles.detailWrapper} aria-hidden="true">
        {/* Mobile-Only Skeleton (< 1024px) */}
        <div className={styles.mobileSkeletonOnly}>
          <div className={styles.heroCard}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Skeleton width={96} height={22} borderRadius={999} />
              <Skeleton width={110} height={26} borderRadius={999} />
            </div>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <Skeleton width={48} height={48} borderRadius={14} />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <Skeleton width="65%" height={20} borderRadius={6} />
                <Skeleton width="85%" height={14} borderRadius={4} />
              </div>
            </div>
            <Skeleton width="100%" height={36} borderRadius={12} />
          </div>
          <Skeleton width="100%" height={42} borderRadius={12} />
          <div className={styles.card}>
            <Skeleton width="45%" height={18} borderRadius={6} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginTop: 12 }}>
              <Skeleton width="100%" height={96} borderRadius={10} />
              <Skeleton width="100%" height={96} borderRadius={10} />
              <Skeleton width="100%" height={96} borderRadius={10} />
            </div>
          </div>
        </div>

        {/* Desktop-Only 2-Column Skeleton (>= 1024px) */}
        <div className={styles.desktopSkeletonOnly}>
          <div className={styles.desktopBreadcrumbBar}>
            <Skeleton width={220} height={22} borderRadius={6} />
            <Skeleton width={120} height={36} borderRadius={10} />
          </div>
          <div className={styles.desktopWorkspaceGrid}>
            <div className={styles.desktopLeftRail}>
              <div className={styles.heroCard}>
                <Skeleton width="45%" height={20} borderRadius={999} />
                <Skeleton width="75%" height={26} borderRadius={6} />
                <Skeleton width="90%" height={16} borderRadius={4} />
                <Skeleton width="100%" height={40} borderRadius={10} />
                <div style={{ display: 'flex', gap: 8 }}>
                  <Skeleton width="65%" height={34} borderRadius={999} />
                  <Skeleton width="35%" height={34} borderRadius={999} />
                </div>
              </div>
            </div>
            <div className={styles.desktopRightMain}>
              <Skeleton width={280} height={42} borderRadius={12} />
              <div className={styles.card}>
                <Skeleton width="35%" height={20} borderRadius={6} />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginTop: 14 }}>
                  <Skeleton width="100%" height={140} borderRadius={12} />
                  <Skeleton width="100%" height={140} borderRadius={12} />
                  <Skeleton width="100%" height={140} borderRadius={12} />
                </div>
              </div>
              <div className={styles.card}>
                <Skeleton width="40%" height={20} borderRadius={6} />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginTop: 14 }}>
                  <Skeleton width="100%" height={64} borderRadius={10} />
                  <Skeleton width="100%" height={64} borderRadius={10} />
                  <Skeleton width="100%" height={64} borderRadius={10} />
                  <Skeleton width="100%" height={64} borderRadius={10} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </PageLayout>
  );
}
