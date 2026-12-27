import Skeleton from '@/components/ui/Skeleton/Skeleton';
import styles from './page.module.css';

export default function CollectionsLoading() {
  return (
    <>
      {/* Mobile Zero-Flash Skeleton (< 1024px) */}
      <div className={styles.mobileOnly}>
        <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <Skeleton width="100%" height={56} borderRadius={0} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Skeleton width={130} height={24} />
            <Skeleton width={100} height={36} borderRadius={100} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '12px' }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} width="100%" height={160} borderRadius={14} />
            ))}
          </div>
        </div>
      </div>

      {/* Desktop Zero-Flash Collections Desk Skeleton (>= 1024px) */}
      <div className={styles.desktopWorkspace}>
        <div className={styles.desktopSkeletonWrap}>
          <div className={styles.desktopSkeletonHeader}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Skeleton width={230} height={28} borderRadius={8} />
              <Skeleton width={360} height={15} borderRadius={6} />
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <Skeleton width={110} height={36} borderRadius={10} />
              <Skeleton width={105} height={36} borderRadius={10} />
              <Skeleton width={115} height={36} borderRadius={10} />
            </div>
          </div>

          <Skeleton width="100%" height={134} borderRadius={16} />
          <Skeleton width="100%" height={54} borderRadius={14} />

          <div className={styles.desktopSkeletonSplit}>
            <Skeleton width="100%" height={420} borderRadius={16} />
            <Skeleton width="100%" height={480} borderRadius={16} />
          </div>
        </div>
      </div>
    </>
  );
}
