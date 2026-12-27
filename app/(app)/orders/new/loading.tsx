import Skeleton from '@/components/ui/Skeleton/Skeleton';
import styles from './page.module.css';

export default function NewOrderLoading() {
  return (
    <div className={styles.loadingShell} aria-hidden="true">
      {/* Mobile-Only Skeleton (< 1024px) */}
      <div
        className={styles.mobileSkeletonOnly}
        style={{ maxWidth: '680px', margin: '0 auto', padding: '16px 14px 40px', gap: '14px' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: '48px', marginBottom: '8px' }}>
          <Skeleton width="40px" height="40px" borderRadius={20} />
          <Skeleton width="120px" height="24px" borderRadius={8} />
          <div style={{ width: '40px' }} />
        </div>

        <div style={{ padding: '16px 14px', borderRadius: '16px', background: 'var(--sf-bg-surface)', border: '1px solid var(--sf-border-light)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <Skeleton width="140px" height="20px" borderRadius={6} />
          <Skeleton width="100%" height="44px" borderRadius={12} />
        </div>

        <div style={{ padding: '16px 14px', borderRadius: '16px', background: 'var(--sf-bg-surface)', border: '1px solid var(--sf-border-light)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <Skeleton width="160px" height="20px" borderRadius={6} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
            <Skeleton width="100%" height="130px" borderRadius={12} />
            <Skeleton width="100%" height="130px" borderRadius={12} />
            <Skeleton width="100%" height="130px" borderRadius={12} />
          </div>
        </div>

        <div style={{ padding: '16px 14px', borderRadius: '16px', background: 'var(--sf-bg-surface)', border: '1px solid var(--sf-border-light)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <Skeleton width="140px" height="20px" borderRadius={6} />
          <Skeleton width="100%" height="42px" borderRadius={8} />
          <Skeleton width="100%" height="42px" borderRadius={8} />
        </div>
      </div>

      {/* Desktop-Only 2-Column Workspace Skeleton (>= 1024px) */}
      <div className={styles.desktopSkeletonOnly}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Skeleton width={96} height={18} borderRadius={6} />
            <Skeleton width={160} height={28} borderRadius={8} />
            <Skeleton width={320} height={14} borderRadius={4} />
          </div>
          <Skeleton width={124} height={38} borderRadius={10} />
        </div>

        <div className={styles.desktopSkeletonGrid}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ padding: 20, borderRadius: 16, background: 'var(--sf-bg-surface)', border: '1px solid var(--sf-border-light)', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Skeleton width={180} height={20} borderRadius={6} />
              <Skeleton width="100%" height={42} borderRadius={10} />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
                <Skeleton width="100%" height={56} borderRadius={10} />
                <Skeleton width="100%" height={56} borderRadius={10} />
              </div>
            </div>
            <div style={{ padding: 20, borderRadius: 16, background: 'var(--sf-bg-surface)', border: '1px solid var(--sf-border-light)', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Skeleton width={160} height={20} borderRadius={6} />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10 }}>
                <Skeleton width="100%" height={120} borderRadius={12} />
                <Skeleton width="100%" height={120} borderRadius={12} />
                <Skeleton width="100%" height={120} borderRadius={12} />
                <Skeleton width="100%" height={120} borderRadius={12} />
                <Skeleton width="100%" height={120} borderRadius={12} />
              </div>
            </div>
            <div style={{ padding: 20, borderRadius: 16, background: 'var(--sf-bg-surface)', border: '1px solid var(--sf-border-light)', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Skeleton width={180} height={20} borderRadius={6} />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                <Skeleton width="100%" height={44} borderRadius={10} />
                <Skeleton width="100%" height={44} borderRadius={10} />
              </div>
            </div>
          </div>

          <div style={{ padding: 20, borderRadius: 16, background: 'var(--sf-bg-surface)', border: '1px solid var(--sf-border-light)', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Skeleton width={120} height={20} borderRadius={6} />
              <Skeleton width={64} height={22} borderRadius={999} />
            </div>
            <Skeleton width="100%" height={36} borderRadius={10} />
            <Skeleton width="100%" height={36} borderRadius={10} />
            <Skeleton width="100%" height={36} borderRadius={10} />
            <Skeleton width="100%" height={36} borderRadius={10} />
            <Skeleton width="100%" height={1} borderRadius={0} />
            <Skeleton width="100%" height={64} borderRadius={10} />
            <Skeleton width="100%" height={44} borderRadius={11} />
          </div>
        </div>
      </div>
    </div>
  );
}
