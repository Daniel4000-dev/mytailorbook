import Skeleton from '@/components/ui/Skeleton/Skeleton';
import styles from './OwnerDashboard.module.css';

// Mirrors desktop/OwnerDashboard.tsx's exact 2-band executive Bento layout
// in both Light and Dark mode with zero layout shift on hydration.
export default function DashboardSkeleton() {
  return (
    <div className={styles.content} aria-label="Loading workshop dashboard">
      {/* Band 1: Signature Dark Indigo Hero (7fr) + 2x2 KPI Grid (5fr) */}
      <div className={styles.topBento}>
        <div className={styles.hero} style={{ minHeight: '220px' }}>
          <div className={styles.heroHeaderRow}>
            <div className={styles.heroIdentity}>
              <Skeleton width={160} height={20} borderRadius={6} />
              <Skeleton width={96} height={22} borderRadius={999} />
            </div>
          </div>

          <div className={styles.heroMetricBlock}>
            <Skeleton width={132} height={12} borderRadius={4} />
            <Skeleton width={210} height={42} borderRadius={8} />
          </div>

          <div className={styles.heroFooter}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <Skeleton width={140} height={13} borderRadius={4} />
              <Skeleton width={110} height={13} borderRadius={4} />
            </div>
            <Skeleton width="100%" height={7} borderRadius={999} />
          </div>
        </div>

        <div className={styles.kpiGrid}>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className={styles.kpiCard} style={{ cursor: 'default' }}>
              <div className={styles.kpiHeader}>
                <Skeleton width={96} height={12} borderRadius={4} />
                <Skeleton width={28} height={28} borderRadius={8} />
              </div>
              <Skeleton width={90} height={26} borderRadius={6} />
              <Skeleton width={128} height={12} borderRadius={4} />
            </div>
          ))}
        </div>
      </div>

      {/* Band 2: Active Orders + Inline Pipeline (7fr) | Priorities & Team Rail (5fr) */}
      <div className={styles.workspaceGrid}>
        <div className={styles.mainCol}>
          <div className={styles.panelCard}>
            <div className={styles.sectionHeader}>
              <div className={styles.sectionTitleGroup}>
                <Skeleton width={120} height={18} borderRadius={5} />
                <Skeleton width={76} height={20} borderRadius={999} />
              </div>
              <Skeleton width={82} height={16} borderRadius={6} />
            </div>

            <div className={styles.inlinePipelineWrap}>
              <div className={styles.filterPillsRow}>
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} width={86} height={30} borderRadius={999} />
                ))}
              </div>
              <Skeleton width="100%" height={5} borderRadius={999} />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '4px' }}>
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 2.2fr) 96px 96px 96px',
                    gap: '12px',
                    alignItems: 'center',
                    padding: '10px 8px',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <Skeleton width="62%" height={14} borderRadius={4} />
                    <Skeleton width="44%" height={11} borderRadius={4} />
                  </div>
                  <Skeleton width={72} height={22} borderRadius={999} />
                  <Skeleton width={68} height={13} borderRadius={4} />
                  <Skeleton width={70} height={14} borderRadius={4} />
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className={styles.railCol}>
          <div className={styles.panelCard}>
            <div className={styles.sectionHeader}>
              <Skeleton width={170} height={18} borderRadius={5} />
              <Skeleton width={68} height={20} borderRadius={999} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <Skeleton width="100%" height={56} borderRadius={12} />
              <Skeleton width="100%" height={56} borderRadius={12} />
              <Skeleton width="100%" height={56} borderRadius={12} />
            </div>
          </div>
        </div>
      </div>

      {/* Band 3: Full-Width Team Workload Strip Skeleton */}
      <div className={styles.panelCard}>
        <div className={styles.sectionHeader}>
          <Skeleton width={140} height={18} borderRadius={5} />
          <Skeleton width={88} height={16} borderRadius={5} />
        </div>
        <div className={styles.teamCardGrid}>
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} width="100%" height={54} borderRadius={10} />
          ))}
        </div>
      </div>
    </div>
  );
}
