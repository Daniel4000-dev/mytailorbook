import PageLayout from '@/components/layout/PageLayout/PageLayout';
import TopBar from '@/components/layout/TopBar/TopBar';
import ProductionBoardSkeleton from './_components/ProductionBoardSkeleton';
import styles from './page.module.css';

export default function ProductionLoading() {
  return (
    <PageLayout
      header={
        <div className={styles.mobileHeader}>
          <TopBar title="Production Board" subtitle="From first cut to final stitch." showLogo />
        </div>
      }
    >
      <div className={styles.boardWrapper}>
        <ProductionBoardSkeleton />
      </div>
    </PageLayout>
  );
}
