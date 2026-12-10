import Skeleton from '@/components/ui/Skeleton/Skeleton';
import styles from '../page.module.css';

// CSS-gated dual skeleton:
// - Mobile (< 1024px): keeps the exact WhatsApp 'You' tab skeleton untouched.
// - Desktop (>= 1024px): renders clean settings panel cards matching the right pane
//   inside SettingsLayout so desktop reloads never flash the mobile hero bubble.
export default function SettingsSkeleton() {
  return (
    <div data-testid="settings-skeleton" aria-hidden="true">
      {/* Mobile-Only Skeleton (< 1024px) */}
      <div className={styles.mobileSkeletonOnly}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '12px 0 16px', gap: 10 }}>
          <Skeleton width={140} height={28} borderRadius={18} />
          <Skeleton width={84} height={84} borderRadius="50%" />
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, marginTop: 4 }}>
            <Skeleton width={160} height={22} />
            <Skeleton width={110} height={13} />
          </div>
        </div>

        <div className={styles.groups}>
          {[4, 2, 4, 2, 1].map((rowCount, i) => (
            <div key={i} className={styles.groupCard}>
              {Array.from({ length: rowCount }).map((_, j) => (
                <div key={j} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 16px' }}>
                  <Skeleton width={22} height={22} borderRadius={6} />
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <Skeleton width={120 + (j * 15)} height={15} />
                    <Skeleton width={90 + (j * 12)} height={11} />
                  </div>
                  <Skeleton width={12} height={12} borderRadius={2} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Desktop-Only Settings Pane Skeleton (>= 1024px) */}
      <div className={styles.desktopSkeletonOnly}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ padding: 20, borderRadius: 14, background: 'var(--sf-bg-surface)', border: '1px solid var(--sf-border-light)', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Skeleton width={180} height={18} borderRadius={6} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
              <Skeleton width="100%" height={48} borderRadius={10} />
              <Skeleton width="100%" height={48} borderRadius={10} />
              <Skeleton width="100%" height={48} borderRadius={10} />
              <Skeleton width="100%" height={48} borderRadius={10} />
            </div>
          </div>
          <div style={{ padding: 20, borderRadius: 14, background: 'var(--sf-bg-surface)', border: '1px solid var(--sf-border-light)', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Skeleton width={160} height={18} borderRadius={6} />
            <Skeleton width="100%" height={56} borderRadius={10} />
            <Skeleton width="100%" height={56} borderRadius={10} />
          </div>
        </div>
      </div>
    </div>
  );
}
