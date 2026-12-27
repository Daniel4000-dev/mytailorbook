import Skeleton from '@/components/ui/Skeleton/Skeleton';
import styles from './page.module.css';

export default function FabricsLoading() {
  return (
    <>
      {/* Mobile Zero-Flash Skeleton (< 1024px) */}
      <div
        className={styles.mobileOnly}
        style={{ padding: '16px', display: undefined }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <Skeleton width="100%" height={56} borderRadius={0} />
          <Skeleton width="100%" height={44} borderRadius={12} />
          <div style={{ display: 'flex', gap: '8px' }}>
            <Skeleton width={50} height={34} borderRadius={100} />
            <Skeleton width={70} height={34} borderRadius={100} />
            <Skeleton width={60} height={34} borderRadius={100} />
            <Skeleton width={65} height={34} borderRadius={100} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <Skeleton width="100%" height={180} borderRadius={12} />
                <Skeleton width="70%" height={14} borderRadius={4} />
                <Skeleton width="50%" height={12} borderRadius={4} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Desktop Zero-Flash Master-Detail Skeleton (>= 1024px) */}
      <div className={styles.desktopWorkspace} style={{ padding: '24px 32px' }}>
        <div className={styles.desktopHeader}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Skeleton width={190} height={28} borderRadius={8} />
            <Skeleton width={320} height={15} borderRadius={6} />
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <Skeleton width={95} height={36} borderRadius={10} />
            <Skeleton width={105} height={36} borderRadius={10} />
            <Skeleton width={90} height={36} borderRadius={10} />
            <Skeleton width={115} height={36} borderRadius={10} />
          </div>
        </div>

        <Skeleton width="100%" height={56} borderRadius={14} />

        <div className={styles.splitGrid}>
          <div className={styles.desktopCardGrid}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className={styles.skeletonCard}>
                <Skeleton width="100%" height={170} borderRadius={12} />
                <Skeleton width="72%" height={14} borderRadius={4} />
                <Skeleton width="48%" height={12} borderRadius={4} />
              </div>
            ))}
          </div>
          <div className={styles.inspectorSkeleton}>
            <Skeleton width="100%" height={36} borderRadius={8} />
            <Skeleton width="100%" height={220} borderRadius={12} />
            <Skeleton width="68%" height={18} borderRadius={6} />
            <Skeleton width="100%" height={92} borderRadius={10} />
            <Skeleton width="100%" height={42} borderRadius={10} />
          </div>
        </div>
      </div>
    </>
  );
}
