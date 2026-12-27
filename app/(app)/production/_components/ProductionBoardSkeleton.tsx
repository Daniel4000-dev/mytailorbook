import Skeleton from '@/components/ui/Skeleton/Skeleton';
import boardStyles from './ProductionBoard.module.css';
import cardStyles from './OrderListCard.module.css';

// Pure CSS media-query skeleton swap:
// - Mobile (< 1024px): keeps the exact single-column stage card skeleton untouched.
// - Desktop (>= 1024px): renders the executive header, toolbar, and 5-column Kanban
//   skeleton so desktop reloads never flash the mobile layout.
export default function ProductionBoardSkeleton() {
  const kanbanCols = Array.from({ length: 4 });

  return (
    <div data-testid="production-board-skeleton">
      {/* Mobile-Only Skeleton (< 1024px) */}
      <div className={boardStyles.mobileSkeletonOnly} aria-hidden="true">
        <div className={boardStyles.searchBar}>
          <Skeleton width="100%" height={44} borderRadius={22} />
        </div>

        <div className={boardStyles.pillRow}>
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} width={i === 0 ? 64 : 110} height={40} borderRadius={20} />
          ))}
        </div>

        <div className={boardStyles.stageSection}>
          <div style={{ padding: '16px 0', marginBottom: 16 }}>
            <Skeleton width={180} height={28} />
          </div>
          <div className={boardStyles.cardList}>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className={cardStyles.card}>
                <Skeleton width="100%" height={176} borderRadius={0} />
                <div className={cardStyles.content}>
                  <Skeleton width="60%" height={18} />
                  <div style={{ marginTop: 8 }}>
                    <Skeleton width="40%" height={13} />
                  </div>
                  <div style={{ marginTop: 14 }}>
                    <Skeleton width="55%" height={12} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Desktop-Only 5-Column Kanban Skeleton (>= 1024px) */}
      <div className={boardStyles.desktopSkeletonOnly} aria-hidden="true">
        <div className={boardStyles.desktopPageHeader} style={{ marginBottom: 0 }}>
          <div className={boardStyles.desktopPageHeaderLeft}>
            <div className={boardStyles.desktopTitleRow}>
              <Skeleton width={144} height={28} borderRadius={8} />
              <Skeleton width={68} height={22} borderRadius={999} />
            </div>
            <Skeleton width={360} height={14} borderRadius={4} style={{ marginTop: 6 }} />
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <Skeleton width={156} height={38} borderRadius={10} />
            <Skeleton width={118} height={38} borderRadius={10} />
          </div>
        </div>

        <div className={boardStyles.boardToolbar} style={{ marginBottom: 0 }}>
          <Skeleton width={380} height={40} borderRadius={10} />
          <div style={{ display: 'flex', gap: 10 }}>
            <Skeleton width={130} height={38} borderRadius={10} />
            <Skeleton width={196} height={38} borderRadius={10} />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          {[76, 94, 82, 108, 96].map((w, i) => (
            <Skeleton key={i} width={w} height={30} borderRadius={999} />
          ))}
        </div>

        <div className={boardStyles.desktopKanbanSkeletonGrid}>
          {kanbanCols.map((_, colIdx) => (
            <div key={colIdx} className={boardStyles.desktopKanbanSkeletonCol}>
              <div className={boardStyles.desktopKanbanSkeletonHeader}>
                <Skeleton width={92} height={15} borderRadius={4} />
                <Skeleton width={26} height={20} borderRadius={999} />
              </div>
              <Skeleton width="100%" height={116} borderRadius={12} />
              {colIdx < 4 && <Skeleton width="100%" height={116} borderRadius={12} />}
              {colIdx % 2 === 0 && <Skeleton width="100%" height={98} borderRadius={12} />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
