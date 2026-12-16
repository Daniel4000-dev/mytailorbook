'use client';

import { useRef, useState } from 'react';
import BottomSheet from '@/components/ui/BottomSheet/BottomSheet';
import Symbol from '@/components/ui/Symbol/Symbol';
import WhatsappIcon from '@/components/ui/WhatsappIcon/WhatsappIcon';
import ReceiptCard from '@/app/receipt/[orderId]/_components/ReceiptCard';
import { useToast } from '@/contexts/ToastContext';
import { getWhatsAppLink } from '@/lib/formatters';
import { getReceiptShareCaption, shareReceiptImageFile } from '@/lib/receipt';
import { ROUTES } from '@/lib/routes';
import { getBalanceOwed } from '@/lib/types';
import type { Customer, Order, Shop } from '@/lib/types';
import styles from './OrderReceiptShareSheet.module.css';

export interface OrderReceiptShareSheetProps {
  isOpen: boolean;
  onClose: () => void;
  order: Order | null;
  customer: Customer | null;
  shop: Shop | null;
  title?: string;
  description?: string;
  clientStageLabel?: string;
  garmentSubtitle?: string;
  trackingUrl?: string;
  whatsAppTrackingMessage?: string;
  savedOffline?: boolean;
  onViewOrderDetails?: () => void;
}

export default function OrderReceiptShareSheet({
  isOpen,
  onClose,
  order,
  customer,
  shop,
  title = 'Order Created Successfully',
  description,
  clientStageLabel = 'Order Confirmed',
  garmentSubtitle,
  trackingUrl,
  whatsAppTrackingMessage,
  savedOffline = false,
  onViewOrderDetails,
}: OrderReceiptShareSheetProps) {
  const { showToast } = useToast();
  const [sharingReceipt, setSharingReceipt] = useState(false);
  const receiptCaptureRef = useRef<HTMLDivElement>(null);

  const resolvedTrackingUrl = !savedOffline
    ? trackingUrl || (order ? ROUTES.publicTrackUrl(order) : '')
    : '';

  const receiptCaption = getReceiptShareCaption(resolvedTrackingUrl || null);
  const trackingShareText = whatsAppTrackingMessage || receiptCaption;

  const handleShareReceiptImage = async () => {
    const container = receiptCaptureRef.current;
    const node = container?.querySelector('[data-receipt-capture]') as HTMLElement | null;
    if (!node) {
      showToast('Receipt preview is not ready yet. Please try again.', 'error');
      return;
    }

    setSharingReceipt(true);
    try {
      const refTag = order?.id
        ? order.id.replace(/-/g, '').slice(0, 8).toUpperCase()
        : 'ORDER';
      const outcome = await shareReceiptImageFile({
        node,
        fileName: `receipt-${refTag}.png`,
        title: `Order Receipt — ${shop?.name || 'MyStitchBook'}`,
        text: receiptCaption,
      });

      if (outcome === 'shared') {
        showToast('Receipt image shared!', 'success');
      } else if (outcome === 'downloaded') {
        showToast('Receipt image downloaded & tracking note copied!', 'success');
      }
    } catch {
      showToast('Failed to create receipt image', 'error');
    } finally {
      setSharingReceipt(false);
    }
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Order Receipt">
      {order && customer && (
        <div className={styles.receiptModal}>
          <div className={styles.successIconWrap}>
            <Symbol name="verified" size={32} className={styles.successIcon} />
          </div>

          <h3 className={styles.receiptTitle}>
            {savedOffline ? 'Order Saved on This Device' : title}
          </h3>
          {description && <p className={styles.receiptDesc}>{description}</p>}

          {/* Visible preview reuses the exact same ReceiptCard as /receipt/[orderId] */}
          <div className={styles.receiptPreviewWrap}>
            <ReceiptCard
              id="order-created-receipt-preview"
              order={order}
              customer={customer}
              shop={shop}
              balanceOwed={getBalanceOwed(order)}
              clientStageLabel={clientStageLabel}
              garmentSubtitle={garmentSubtitle}
            />
          </div>

          {/* Offscreen 420px full-bleed ReceiptCard for crisp, centered PNG export */}
          {isOpen && (
            <div
              ref={receiptCaptureRef}
              aria-hidden="true"
              style={{
                position: 'fixed',
                left: '-9999px',
                top: 0,
                width: '420px',
                pointerEvents: 'none',
              }}
            >
              <div data-receipt-capture="true">
                <ReceiptCard
                  id="order-created-receipt-capture"
                  order={order}
                  customer={customer}
                  shop={shop}
                  balanceOwed={getBalanceOwed(order)}
                  clientStageLabel={clientStageLabel}
                  garmentSubtitle={garmentSubtitle}
                />
              </div>
            </div>
          )}

          {/* Unified Actions: Share Receipt, Share Tracking Link, View Order Details */}
          <div className={styles.receiptActionsGroup}>
            <button
              type="button"
              className={styles.shareImageReceiptBtn}
              onClick={handleShareReceiptImage}
              disabled={sharingReceipt}
            >
              {sharingReceipt ? (
                <Symbol name="progress_activity" size={18} className="global-spinner" />
              ) : (
                <Symbol name="share" size={18} />
              )}
              <span>{sharingReceipt ? 'Generating Receipt…' : 'Share Receipt'}</span>
            </button>

            {customer.whatsappNumber && (
              savedOffline ? (
                <button
                  type="button"
                  disabled
                  className={styles.whatsappTextBtn}
                  title="Order is saved offline. Reconnect and sync first to share the live tracking link."
                >
                  <WhatsappIcon size={16} />
                  <span>Share Tracking Link After Sync</span>
                </button>
              ) : (
                <a
                  href={getWhatsAppLink(customer.whatsappNumber, trackingShareText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.whatsappTextBtn}
                >
                  <WhatsappIcon size={16} />
                  <span>Share Tracking Link</span>
                </a>
              )
            )}

            {onViewOrderDetails && (
              <button
                type="button"
                className={styles.viewOrderBtn}
                onClick={onViewOrderDetails}
              >
                <Symbol name="arrow_forward" size={16} />
                <span>View Order Details</span>
              </button>
            )}
          </div>
        </div>
      )}
    </BottomSheet>
  );
}
