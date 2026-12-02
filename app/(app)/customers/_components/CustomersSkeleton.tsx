import Skeleton from '@/components/ui/Skeleton/Skeleton';
import styles from '../page.module.css';

// Mirrors the real customers page markup (4-metric kpiGrid, searchBarRow with
// genderSegment, styleLeadRail pills, and customerFeed rows) using the exact
// same CSS module classes so there is zero layout shift when data resolves.
export default function CustomersSkeleton() {
  const kpiCards = Array.from({ length: 4 });
  const stylePills = [68, 84, 76, 92];
  const rows = Array.from({ length: 6 });

  return (
    <div data-testid="customers-skeleton">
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

      {/* 3. Customer Feed Rows */}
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
    </div>
  );
}
