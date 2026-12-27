'use client';

import { Suspense } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import PageLayout from '@/components/layout/PageLayout/PageLayout';
import TopBar from '@/components/layout/TopBar/TopBar';
import ProductionBoard from './_components/ProductionBoard';
import ProductionBoardSkeleton from './_components/ProductionBoardSkeleton';
import NotificationBell from '@/components/layout/NotificationBell/NotificationBell';
import styles from './page.module.css';

export default function ProductionPage() {
  const { user } = useAuth();

  return (
    <PageLayout
      header={
        <div className={styles.mobileHeader}>
          <TopBar
            title="Production Board"
            subtitle="From first cut to final stitch."
            showLogo
            rightAction={
              <div className={styles.headerActions}>
                <NotificationBell />
              </div>
            }
          />
        </div>
      }
    >
      <div className={styles.boardWrapper}>
        <Suspense fallback={<ProductionBoardSkeleton />}>
          <ProductionBoard userRole={user?.role || 'Staff'} />
        </Suspense>
      </div>
    </PageLayout>
  );
}
