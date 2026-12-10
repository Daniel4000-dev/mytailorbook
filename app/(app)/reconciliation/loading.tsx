import Skeleton from '@/components/ui/Skeleton/Skeleton';
import styles from './page.module.css';

export default function ReconciliationLoading() {
  return (
    <>
      {/* Mobile Zero-Flash Skeleton (< 1024px) */}
      <div className={styles.mobileOnly}>
        <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <Skeleton width="100%" height={56} borderRadius={0} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <Skeleton width="100%" height={88} borderRadius={14} />
            <Skeleton width="100%" height={88} borderRadius={14} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <Skeleton width="100%" height={120} borderRadius={16} />
            <Skeleton width="100%" height={120} borderRadius={16} />
          </div>
        </div>
      </div>

      {/* Desktop Zero-Flash Cash Book Skeleton (>= 1024px) */}
      <div className={styles.desktopWorkspace}>
        <div className={styles.desktopSkeletonWrap} style={{ padding: '24px 32px' }}>
          <div className={styles.desktopSkeletonHeader}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Skeleton width={250} height={28} borderRadius={8} />
              <Skeleton width={360} height={15} borderRadius={6} />
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <Skeleton width={160} height={36} borderRadius={10} />
              <Skeleton width={110} height={36} borderRadius={10} />
              <Skeleton width={125} height={36} borderRadius={10} />
            </div>
          </div>

          <div className={styles.desktopSkeletonKpis}>
            <Skeleton width="100%" height={96} borderRadius={14} />
            <Skeleton width="100%" height={96} borderRadius={14} />
            <Skeleton width="100%" height={96} borderRadius={14} />
            <Skeleton width="100%" height={96} borderRadius={14} />
          </div>

          <div className={styles.desktopSkeletonSplit}>
            <Skeleton width="100%" height={440} borderRadius={16} />
            <Skeleton width="100%" height={440} borderRadius={16} />
          </div>
        </div>
      </div>
    </>
  );
}
