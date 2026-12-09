'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useData } from '@/contexts/DataContext';
import { ROUTES } from '@/lib/routes';
import PageLayout from '@/components/layout/PageLayout/PageLayout';
import TopBar from '@/components/layout/TopBar/TopBar';
import Skeleton from '@/components/ui/Skeleton/Skeleton';
import UnifiedNewOrderForm from './_components/UnifiedNewOrderForm';
import NewBatchWizard from './_components/NewBatchWizard';
import Symbol from '@/components/ui/Symbol/Symbol';
import styles from './page.module.css';

function OrderTypeSelector({ onSelect }: { onSelect: (type: 'bespoke' | 'rtw') => void }) {
  const router = useRouter();

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push(ROUTES.production);
    }
  };
  
  return (
    <PageLayout
      width="full"
      padding="none"
      header={
        <div className={styles.mobileHeaderOnly}>
          <TopBar title="New Order" showBack onBack={handleBack} />
        </div>
      }
    >
      <div className={styles.selectorContainer}>
        <div className={styles.desktopSelectorHeader}>
          <button type="button" className={styles.desktopBackLink} onClick={handleBack}>
            <Symbol name="arrow_back" size={16} />
            <span>Back</span>
          </button>
        </div>
        <h2 className={styles.selectorTitle}>What are you creating?</h2>
        <p className={styles.selectorSubtitle}>Select the production workflow for this order</p>

        <div className={styles.selectorCardsGrid}>
          <button
            type="button"
            onClick={() => onSelect('bespoke')}
            className={styles.typeOptionCard}
          >
            <div className={styles.typeIconWrap}>
              <Symbol name="person" size={24} />
            </div>
            <div className={styles.typeTextWrap}>
              <h3 className={styles.typeOptionTitle}>Custom Order</h3>
              <p className={styles.typeOptionDesc}>For a specific customer with custom measurements and styles.</p>
            </div>
            <Symbol name="chevron_right" size={20} className={styles.typeChevron} />
          </button>

          <button
            type="button"
            onClick={() => onSelect('rtw')}
            className={styles.typeOptionCard}
          >
            <div className={styles.typeIconWrap}>
              <Symbol name="precision_manufacturing" size={24} />
            </div>
            <div className={styles.typeTextWrap}>
              <h3 className={styles.typeOptionTitle}>Ready-to-Wear (RTW)</h3>
              <p className={styles.typeOptionDesc}>Create standard sizes (S, M, L, XL) for shop inventory.</p>
            </div>
            <Symbol name="chevron_right" size={20} className={styles.typeChevron} />
          </button>
        </div>
      </div>
    </PageLayout>
  );
}

function NewOrderLoadingSkeleton() {
  return (
    <PageLayout
      width="full"
      padding="none"
      header={
        <div className={styles.mobileHeaderOnly}>
          <TopBar title="New Order" showBack />
        </div>
      }
    >
      <div className={styles.loadingShell} data-testid="new-order-skeleton" aria-hidden="true">
        <div className={styles.mobileSkeletonOnly}>
          <Skeleton width="100%" height={130} borderRadius={18} />
          <Skeleton width="100%" height={220} borderRadius={18} />
          <Skeleton width="100%" height={180} borderRadius={18} />
        </div>
        <div className={styles.desktopSkeletonOnly}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Skeleton width={160} height={28} borderRadius={8} />
              <Skeleton width={320} height={14} borderRadius={4} />
            </div>
            <Skeleton width={124} height={38} borderRadius={10} />
          </div>
          <div className={styles.desktopSkeletonGrid}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <Skeleton width="100%" height={150} borderRadius={16} />
              <Skeleton width="100%" height={260} borderRadius={16} />
              <Skeleton width="100%" height={200} borderRadius={16} />
            </div>
            <Skeleton width="100%" height={420} borderRadius={16} />
          </div>
        </div>
      </div>
    </PageLayout>
  );
}

function NewOrderPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { currentShop, isLoaded } = useData();
  const [selectedType, setSelectedType] = useState<'bespoke' | 'rtw' | null>(null);

  const mode = currentShop?.businessMode || 'bespoke';
  const hasBespokeDeepLink = Boolean(
    searchParams.get('customer') || searchParams.get('repeatOrder') || searchParams.get('style')
  );

  // In pure RTW mode, all order intake is rack inventory & sales intake.
  // Direct access to /orders/new cleanly redirects to the Stock intake flow.
  if (isLoaded && mode === 'rtw') {
    router.replace(`${ROUTES.stock}?action=add`);
    return null;
  }

  if (!isLoaded) return <NewOrderLoadingSkeleton />;

  if (mode === 'bespoke' || hasBespokeDeepLink) {
    return <UnifiedNewOrderForm />;
  }

  // Hybrid Mode
  if (!selectedType) {
    return <OrderTypeSelector onSelect={setSelectedType} />;
  }

  if (selectedType === 'rtw') {
    return <NewBatchWizard />;
  }

  return <UnifiedNewOrderForm />;
}

export default function NewOrderPage() {
  return (
    <Suspense fallback={<NewOrderLoadingSkeleton />}>
      <NewOrderPageInner />
    </Suspense>
  );
}
