'use client';

import { useRef, useState } from 'react';
import BottomSheet from '@/components/ui/BottomSheet/BottomSheet';
import Symbol from '@/components/ui/Symbol/Symbol';
import WhatsappIcon from '@/components/ui/WhatsappIcon/WhatsappIcon';
import ReceiptCard from '@/app/receipt/[orderId]/_components/ReceiptCard';
import { useToast } from '@/contexts/ToastContext';
import { getWhatsAppLink } from '@/lib/formatters';
import { getBalanceOwed } from '@/lib/types';
import type { Customer, Order, OrderStatus, Shop } from '@/lib/types';
import styles from './WhatsAppOptionsSheet.module.css';

interface WhatsAppOptionsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  customerName: string;
  whatsappNumber: string;
  progressMessage: string;
  orderStatus?: OrderStatus;
  garmentName?: string;
  shopName?: string;
  orderRef?: string;
  order?: Order | null;
  customer?: Customer | null;
  shop?: Shop | null;
  clientStageLabel?: string;
}

export default function WhatsAppOptionsSheet({
  isOpen,
  onClose,
  customerName,
  whatsappNumber,
  progressMessage,
  orderStatus,
  garmentName,
  shopName,
  orderRef,
  order,
  customer,
  shop,
  clientStageLabel,
}: WhatsAppOptionsSheetProps) {
  const { showToast } = useToast();
  const [sharingReceipt, setSharingReceipt] = useState(false);
  const receiptCaptureRef = useRef<HTMLDivElement>(null);

  const firstName = customerName.split(' ')[0] || 'Client';
  const garment = garmentName ? garmentName.replace(/\[[^\]]+\]/g, '').trim() : 'outfit';
  const shopDisplay = shopName || shop?.name || 'our shop';

  const receiptCaption = `Hello ${firstName}. Here is your receipt for your order from ${shopDisplay} for your ${garment}${
    orderRef ? ` (Ref #${orderRef})` : ''
  }. Thank you for your patronage.`;

  const eventPhotosMessage = `Hello ${firstName}! Thank you for choosing ${shopDisplay} for your ${garment}${
    orderRef ? ` (Ref #${orderRef})` : ''
  }. We hope you love the fit and look amazing! When you wear it out to your event, please share a few pictures with us or tag us on social media so we can celebrate you in our shop lookbook.`;

  const handleShareReceiptImage = async () => {
    const container = receiptCaptureRef.current;
    const node = container?.querySelector('#receipt-card') as HTMLElement | null;
    if (!node) {
      showToast('Receipt preview is not ready yet. Please try again.', 'error');
      return;
    }

    setSharingReceipt(true);
    const root = document.documentElement;
    const priorTheme = root.getAttribute('data-theme');
    root.setAttribute('data-theme', 'light');
    try {
      const { toBlob } = await import('html-to-image');
      const blob = await toBlob(node, {
        pixelRatio: 2.5,
        backgroundColor: '#ffffff',
        width: 420,
        style: {
          width: '420px',
          maxWidth: '420px',
          margin: '0',
          boxSizing: 'border-box',
          boxShadow: 'none',
        },
      });
      if (!blob) throw new Error('Could not render receipt image');

      const refTag = orderRef || (order?.id ? order.id.replace(/-/g, '').slice(0, 8).toUpperCase() : 'ORDER');
      const fileName = `receipt-${refTag}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });

      if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: `Order Receipt — ${shopDisplay}`,
            text: receiptCaption,
          });
          showToast('Receipt image shared!', 'success');
          onClose();
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }

      // Desktop / fallback: download PNG image and copy the caption text so it can be pasted straight into WhatsApp
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);

      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(receiptCaption).catch(() => {});
      }
      showToast('Receipt image downloaded & caption copied for WhatsApp!', 'success');
      onClose();
    } catch {
      showToast('Failed to generate receipt image', 'error');
    } finally {
      if (priorTheme) root.setAttribute('data-theme', priorTheme);
      else root.removeAttribute('data-theme');
      setSharingReceipt(false);
    }
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} variant="modal" noPadding>
      <div className={styles.container}>
        <div className={styles.header}>
          <WhatsappIcon size={22} />
          <h3>Message {firstName}</h3>
        </div>

        <div className={styles.optionsList}>
          <a
            href={getWhatsAppLink(whatsappNumber, progressMessage)}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.optionBtn}
            onClick={onClose}
          >
            <div className={styles.optionIcon}>
              <Symbol name="send" size={18} />
            </div>
            <div className={styles.optionText}>
              <span className={styles.optionTitle}>Send Progress Report</span>
              <span className={styles.optionDesc}>Pre-filled with current order status and tracking link</span>
            </div>
          </a>

          {order && (
            <button
              type="button"
              className={styles.optionBtn}
              onClick={handleShareReceiptImage}
              disabled={sharingReceipt}
            >
              <div className={styles.optionIcon} style={{ backgroundColor: 'rgba(67, 56, 202, 0.12)', color: '#4338CA' }}>
                <Symbol name="receipt_long" size={18} />
              </div>
              <div className={styles.optionText}>
                <span className={styles.optionTitle}>
                  {sharingReceipt ? 'Generating Receipt Image…' : 'Send Receipt Image'}
                </span>
                <span className={styles.optionDesc}>
                  Shares the official receipt image with a courteous message for {firstName}
                </span>
              </div>
            </button>
          )}

          {(orderStatus === 'Ready' || orderStatus === 'Delivered') && (
            <a
              href={getWhatsAppLink(whatsappNumber, eventPhotosMessage)}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.optionBtn}
              onClick={onClose}
            >
              <div className={styles.optionIcon} style={{ backgroundColor: 'rgba(139, 92, 246, 0.15)', color: '#A78BFA' }}>
                <Symbol name="photo_camera" size={18} />
              </div>
              <div className={styles.optionText}>
                <span className={styles.optionTitle}>Request Client Event Photos</span>
                <span className={styles.optionDesc}>Ask client to send photos wearing the outfit to feature in lookbook</span>
              </div>
            </a>
          )}
        </div>

        {/* Offscreen ReceiptCard used to capture the exact PNG receipt image on demand */}
        {isOpen && order && (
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
            <ReceiptCard
              order={order}
              customer={customer ?? null}
              shop={shop ?? null}
              balanceOwed={getBalanceOwed(order)}
              clientStageLabel={clientStageLabel || order.status}
            />
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
