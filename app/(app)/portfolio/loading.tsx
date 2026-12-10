import Skeleton from '@/components/ui/Skeleton/Skeleton';
import styles from './page.module.css';

export default function OwnPortfolioLoading() {
  return (
    <>
      {/* Mobile Zero-Flash Skeleton (< 1024px) */}
      <div className={styles.mobileOnlySkeleton}>
        <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <Skeleton width="100%" height={220} />
          <Skeleton width="60%" height={20} />
          <Skeleton width="100%" height={14} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px' }}>
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} width="100%" height={160} />
            ))}
          </div>
        </div>
      </div>

      {/* Desktop Zero-Flash Storefront Studio Skeleton (>= 1024px) */}
      <div className={styles.desktopOnlySkeleton}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Skeleton width={200} height={28} borderRadius={8} />
              <Skeleton width={360} height={15} borderRadius={6} />
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <Skeleton width={125} height={36} borderRadius={10} />
              <Skeleton width={120} height={36} borderRadius={10} />
              <Skeleton width={115} height={36} borderRadius={10} />
            </div>
          </div>
          <Skeleton width={460} height={46} borderRadius={12} />
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 410px', gap: 24 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <Skeleton key={i} width="100%" height={220} borderRadius={14} />
              ))}
            </div>
            <Skeleton width="100%" height={540} borderRadius={20} />
          </div>
        </div>
      </div>
    </>
  );
}
