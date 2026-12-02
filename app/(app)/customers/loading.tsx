import Skeleton from '@/components/ui/Skeleton/Skeleton';
import CustomersSkeleton from './_components/CustomersSkeleton';

export default function CustomersLoading() {
  return (
    <div style={{ padding: '0 16px 24px', maxWidth: '1040px', margin: '0 auto' }}>
      {/* TopBar placeholder matching PageLayout header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: '56px', marginBottom: '12px' }}>
        <Skeleton width="120px" height="24px" borderRadius={6} />
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Skeleton width="36px" height="36px" borderRadius={18} />
          <Skeleton width="36px" height="36px" borderRadius={18} />
        </div>
      </div>

      <CustomersSkeleton />
    </div>
  );
}
