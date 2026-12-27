import Skeleton from '@/components/ui/Skeleton/Skeleton';
import styles from '../page.module.css';

// Mirrors the real customers page markup (desktop header, 4-metric kpiGrid,
// searchBarRow with genderSegment, styleLeadRail pills, mobile customerFeed,
// and desktop table) using pure CSS media queries so desktop never flashes
// the mobile skeleton on reload.
export default function CustomersSkeleton() {
  const kpiCards = Array.from({ length: 4 });
  const stylePills = [68, 84, 76, 92];
  const rows = Array.from({ length: 6 });

  return (
    <div className={styles.desktopCanvas} data-testid="customers-skeleton">
      {/* 0. Desktop-Only Header Skeleton */}
      <div className={styles.desktopPageHeader} aria-hidden="true">
        <div className={styles.desktopPageHeaderLeft}>
          <div className={styles.desktopTitleRow}>
            <Skeleton width={132} height={28} borderRadius={8} />
            <Skeleton width={34} height={22} borderRadius={999} />
          </div>
          <Skeleton width={290} height={14} borderRadius={4} style={{ marginTop: 6 }} />
        </div>
        <Skeleton width={126} height={38} borderRadius={10} />
      </div>

      {/* 1. Four-Metric Client Pulse Grid */}
      <div className={styles.kpiGrid} aria-hidden="true">
        {kpiCards.map((_, i) => (
          <div key={i} className={styles.kpiCard}>
            <div className={styles.kpiTopRow}>
              <Skeleton width={28} height={28} borderRadius={8} />
              <Skeleton width={32} height={22} borderRadius={6} />
            </div>
            <Skeleton width="72%" height={12} borderRadius={4} />
          </div>
        ))}
      </div>

      {/* 2. Search Bar Pill + Gender Segmented Switch */}
      <div className={styles.searchBarRow} aria-hidden="true">
        <div className={styles.searchBarPill}>
          <Skeleton width={16} height={16} borderRadius="50%" />
          <Skeleton width="65%" height={14} borderRadius={4} />
        </div>
        <div className={styles.genderSegment}>
          <Skeleton width={34} height={24} borderRadius={12} />
          <Skeleton width={36} height={24} borderRadius={12} />
          <Skeleton width={48} height={24} borderRadius={12} />
        </div>
      </div>

      {/* 2b. Style Lead Pill Rail */}
      <div className={styles.styleLeadRail} aria-hidden="true">
        {stylePills.map((w, i) => (
          <Skeleton key={i} width={w} height={30} borderRadius={999} />
        ))}
      </div>

      {/* 3a. Mobile Customer Feed Rows (< 1024px) */}
      <div className={styles.customerFeed} aria-hidden="true">
        {rows.map((_, i) => (
          <div key={i} className={styles.customerRow}>
            <div className={styles.avatarWrap}>
              <Skeleton width={44} height={44} borderRadius="50%" />
            </div>
            <div className={styles.customerInfo}>
              <div className={styles.customerHeaderLine}>
                <Skeleton width={i % 2 === 0 ? '48%' : '56%'} height={15} borderRadius={4} />
              </div>
              <div className={styles.customerSubtitle}>
                <Skeleton width={i % 2 === 0 ? '72%' : '62%'} height={12} borderRadius={4} />
              </div>
            </div>
            <div className={styles.rightActionCol}>
              <Skeleton width={30} height={30} borderRadius="50%" />
              <Skeleton width={30} height={30} borderRadius="50%" />
              <Skeleton width={14} height={14} borderRadius={4} />
            </div>
          </div>
        ))}
      </div>

      {/* 3b. Desktop Table Skeleton (>= 1024px) */}
      <div className={styles.desktopTableCard} aria-hidden="true">
        <div className={styles.desktopTableSkeletonHead}>
          <Skeleton width={80} height={12} borderRadius={4} />
          <Skeleton width={70} height={12} borderRadius={4} />
          <Skeleton width={110} height={12} borderRadius={4} />
          <Skeleton width={60} height={12} borderRadius={4} />
          <Skeleton width={70} height={12} borderRadius={4} />
          <Skeleton width={64} height={12} borderRadius={4} />
        </div>
        {rows.map((_, i) => (
          <div key={i} className={styles.desktopTableSkeletonRow}>
            <div className={styles.tableClientCell}>
              <Skeleton width={36} height={36} borderRadius="50%" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <Skeleton width={i % 2 === 0 ? 140 : 165} height={14} borderRadius={4} />
                <Skeleton width={95} height={11} borderRadius={4} />
              </div>
            </div>
            <Skeleton width={112} height={13} borderRadius={4} />
            <Skeleton width={i % 2 === 0 ? 150 : 124} height={22} borderRadius={999} />
            <Skeleton width={64} height={13} borderRadius={4} />
            <Skeleton width={76} height={22} borderRadius={999} />
            <div className={styles.tableRowActions}>
              <Skeleton width={30} height={30} borderRadius="50%" />
              <Skeleton width={30} height={30} borderRadius="50%" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
