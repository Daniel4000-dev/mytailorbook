import type { Metadata } from 'next';
import Link from 'next/link';
import Symbol from '@/components/ui/Symbol/Symbol';
import { getPublicOrderView } from '@/app/public-actions';
import { getBalanceOwed } from '@/lib/types';
import { STATUS_CONFIG } from '@/lib/constants';
import { ROUTES } from '@/lib/routes';
import ReceiptActions from './_components/ReceiptActions';
import ReceiptCard from './_components/ReceiptCard';
import styles from './page.module.css';

// Private-by-link customer page (real names, financials) — must never
// show up in search results even though it's technically public/unauthed.
export const metadata: Metadata = { robots: { index: false, follow: false } };

// Revalidate public receipt cache every 5 minutes to eliminate redundant database reads
// on repeat visits or shared WhatsApp links without serving stale payment state.
export const revalidate = 300;

export default async function ReceiptPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  const view = await getPublicOrderView(orderId);

  if (!view) {
    return (
      <div className={styles.page}>
        <div className={styles.notFoundCard}>
          <h2>Receipt Not Found</h2>
          <p>
            This order receipt could not be located. Please check the link or contact your tailor.
          </p>
        </div>
      </div>
    );
  }

  const { order, customer, shop } = view;
  const balanceOwed = getBalanceOwed(order);

  const clientStageLabel =
    {
      Documented: 'Order Confirmed',
      Cutting: 'Fabric & Cutting',
      Sewing: 'Tailoring & Stitching',
      Ready: 'Ready for Collection',
      Delivered: 'Completed & Received',
    }[order.status] || STATUS_CONFIG[order.status]?.label || order.status;

  return (
    <div className={styles.page}>
      <div className={`${styles.actionsBar} noPrint`}>
        <Link href={ROUTES.track(order)} className={styles.trackPill}>
          <Symbol name="visibility" size={16} />
          <span>Track Garment</span>
        </Link>
        <ReceiptActions
          fileName={`receipt-${order.id.slice(-8).toUpperCase()}`}
          trackingUrl={ROUTES.publicTrackUrl(order)}
        />
      </div>

      <ReceiptCard
        order={order}
        customer={customer}
        shop={shop}
        balanceOwed={balanceOwed}
        clientStageLabel={clientStageLabel}
      />
    </div>
  );
}
