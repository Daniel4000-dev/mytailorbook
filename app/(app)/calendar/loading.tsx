import Skeleton from '@/components/ui/Skeleton/Skeleton';
import styles from './page.module.css';

export default function CalendarLoading() {
  return (
    <>
      {/* Mobile Zero-Flash Skeleton (< 1024px) */}
      <div className={styles.mobileOnly}>
        <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <Skeleton width="100%" height={56} borderRadius={0} />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Skeleton width={140} height={28} borderRadius={8} />
            <div style={{ display: 'flex', gap: '8px' }}>
              <Skeleton width={36} height={36} borderRadius={8} />
              <Skeleton width={36} height={36} borderRadius={8} />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', overflowX: 'hidden' }}>
            <Skeleton width={64} height={32} borderRadius={100} />
            <Skeleton width={88} height={32} borderRadius={100} />
            <Skeleton width={96} height={32} borderRadius={100} />
            <Skeleton width={72} height={32} borderRadius={100} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px' }}>
            {Array.from({ length: 35 }).map((_, i) => (
              <Skeleton key={i} width="100%" height={48} borderRadius={8} />
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '12px' }}>
            <Skeleton width={120} height={18} />
            <Skeleton width="100%" height={72} borderRadius={12} />
            <Skeleton width="100%" height={72} borderRadius={12} />
          </div>
        </div>
      </div>

      {/* Desktop Zero-Flash Command Center Skeleton (>= 1024px) */}
      <div className={styles.desktopWorkspace}>
        <div className={styles.desktopSkeletonWrap} style={{ padding: '24px 32px' }}>
          <div className={styles.desktopSkeletonHeader}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Skeleton width={210} height={28} borderRadius={8} />
              <Skeleton width={340} height={15} borderRadius={6} />
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <Skeleton width={115} height={36} borderRadius={10} />
              <Skeleton width={100} height={36} borderRadius={10} />
              <Skeleton width={125} height={36} borderRadius={10} />
              <Skeleton width={150} height={36} borderRadius={10} />
            </div>
          </div>

          <Skeleton width="100%" height={54} borderRadius={14} />

          <div className={styles.desktopSkeletonSplit}>
            <Skeleton width="100%" height={540} borderRadius={16} />
            <Skeleton width="100%" height={540} borderRadius={16} />
          </div>
        </div>
      </div>
    </>
  );
}
