'use client';

import { useEffect, useState } from 'react';
import type { Customer, Order, Shop } from '@/lib/types';
import { formatCurrency, formatPhone } from '@/lib/formatters';
import { getWorkshopCrestDataUrl, loadShopLogoAsDataUrl, formatReceiptTimestamp } from '@/lib/receipt';
import { APP_CONFIG } from '@/lib/config';
import Symbol from '@/components/ui/Symbol/Symbol';
import styles from './ReceiptCard.module.css';

interface ReceiptCardProps {
  order: Order;
  customer: Customer | null;
  shop: Shop | null;
  balanceOwed: number;
  clientStageLabel: string;
  garmentSubtitle?: string;
  id?: string;
}

export default function ReceiptCard({
  order,
  customer,
  shop,
  balanceOwed,
  clientStageLabel,
  garmentSubtitle,
  id = 'receipt-card',
}: ReceiptCardProps) {
  const [resolvedLogo, setResolvedLogo] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!shop?.logoUrl) {
      setResolvedLogo(getWorkshopCrestDataUrl(shop?.name));
      return;
    }
    loadShopLogoAsDataUrl(shop.logoUrl).then((dataUrl) => {
      if (active) {
        setResolvedLogo(dataUrl || getWorkshopCrestDataUrl(shop?.name));
      }
    });
    return () => {
      active = false;
    };
  }, [shop?.logoUrl, shop?.name]);

  const hasCustomerPhone =
    customer?.whatsappNumber &&
    !customer.whatsappNumber.startsWith('000000000') &&
    !customer.whatsappNumber.startsWith('23400');

  const heroStatusText =
    balanceOwed <= 0
      ? 'Payment Successful'
      : order.depositPaid > 0
      ? 'Deposit Confirmed'
      : 'Order Confirmed';

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(order.id);
  const orderRef = isUuid
    ? order.id.replace(/-/g, '').slice(0, 8).toUpperCase()
    : order.id.slice(-8).toUpperCase();

  return (
    <div className={styles.receiptSummaryCard} id={id}>
      {/* Top Scalloped Perforation */}
      <div className={styles.receiptPerforationTop} aria-hidden="true">
        {Array.from({ length: 22 }).map((_, i) => (
          <span key={i} className={styles.perforationHoleTop} />
        ))}
      </div>

      <div className={styles.receiptCardBody}>
        {/* Header: Workshop Brand (Left) and Receipt Ref (Right) */}
        <div className={styles.receiptHeaderRow}>
          <div className={styles.receiptShopBrandWrap}>
            <img
              src={resolvedLogo || getWorkshopCrestDataUrl(shop?.name)}
              alt={shop?.name || 'Workshop Logo'}
              className={styles.receiptShopLogo}
              onError={(e) => {
                e.currentTarget.src = getWorkshopCrestDataUrl(shop?.name);
              }}
            />
            <div className={styles.receiptShopBrandMeta}>
              <span className={styles.receiptShopName}>{shop?.name || APP_CONFIG.name}</span>
              <span className={styles.receiptShopSub}>
                {shop?.phone ? formatPhone(shop.phone) : 'Bespoke Tailoring Workshop'}
              </span>
              {shop?.address && <span className={styles.receiptShopSub}>{shop.address}</span>}
            </div>
          </div>
          <div className={styles.receiptMetaCol}>
            <span className={styles.receiptMetaTitle}>Order Receipt</span>
            <span className={styles.receiptMetaRef}>#{orderRef}</span>
          </div>
        </div>

        {/* Big Centered Hero Amount Section (OPay style) */}
        <div className={styles.receiptHeroAmountSection}>
          <span className={styles.receiptHeroAmount}>
            {formatCurrency(
              order.depositPaid > 0 ? order.depositPaid : order.totalBill,
              shop?.currency
            )}
          </span>
          <span className={styles.receiptHeroStatus}>{heroStatusText}</span>
          <span className={styles.receiptHeroTimestamp}>
            {formatReceiptTimestamp(order.createdAt)}
          </span>
        </div>

        <div className={styles.receiptDividerDashed} />

        {/* Full-Width Key-Value Table (OPay style) */}
        <div className={styles.receiptDetailsTable}>
          <div className={styles.receiptDetailItem}>
            <span className={styles.receiptDetailLabel}>Customer Details</span>
            <div className={styles.receiptDetailValueWrap}>
              <span className={styles.receiptDetailPrimary}>{order.customerName}</span>
              {hasCustomerPhone && (
                <span className={styles.receiptDetailSecondary}>
                  WhatsApp | {formatPhone(customer!.whatsappNumber!)}
                </span>
              )}
            </div>
          </div>

          <div className={styles.receiptDetailItem}>
            <span className={styles.receiptDetailLabel}>Workshop Details</span>
            <div className={styles.receiptDetailValueWrap}>
              <span className={styles.receiptDetailPrimary}>{shop?.name || APP_CONFIG.name}</span>
              <span className={styles.receiptDetailSecondary}>
                {shop?.phone ? formatPhone(shop.phone) : 'Tailoring Workshop'}
              </span>
            </div>
          </div>

          <div className={styles.receiptDetailItem}>
            <span className={styles.receiptDetailLabel}>Garment / Style</span>
            <div className={styles.receiptDetailValueWrap}>
              <span className={styles.receiptDetailPrimary}>{order.orderDetails}</span>
              <span className={styles.receiptDetailSecondary}>{garmentSubtitle || clientStageLabel}</span>
            </div>
          </div>

          <div className={styles.receiptDetailItem}>
            <span className={styles.receiptDetailLabel}>Total Bill</span>
            <div className={styles.receiptDetailValueWrap}>
              <span className={styles.receiptDetailPrimary}>
                {formatCurrency(order.totalBill, shop?.currency)}
              </span>
            </div>
          </div>

          <div className={styles.receiptDetailItem}>
            <span className={styles.receiptDetailLabel}>Deposit Paid</span>
            <div className={styles.receiptDetailValueWrap}>
              <span className={styles.receiptDetailEmerald}>
                {formatCurrency(order.depositPaid, shop?.currency)}
              </span>
            </div>
          </div>

          <div className={styles.receiptDetailItem}>
            <span className={styles.receiptDetailLabel}>Balance Due</span>
            <div className={styles.receiptDetailValueWrap}>
              <span
                className={
                  balanceOwed <= 0 ? styles.receiptDetailEmerald : styles.receiptDetailDue
                }
              >
                {balanceOwed <= 0
                  ? '₦0.00 · Settled'
                  : formatCurrency(balanceOwed, shop?.currency)}
              </span>
            </div>
          </div>

          {order.dueDate && (
            <div className={styles.receiptDetailItem}>
              <span className={styles.receiptDetailLabel}>Estimated Delivery</span>
              <div className={styles.receiptDetailValueWrap}>
                <span className={styles.receiptDetailPrimary}>
                  {new Date(order.dueDate).toLocaleDateString('en-NG', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })}
                </span>
              </div>
            </div>
          )}

          <div className={styles.receiptDetailItem}>
            <span className={styles.receiptDetailLabel}>Order Reference</span>
            <div className={styles.receiptDetailValueWrap}>
              <span className={styles.receiptDetailMono}>MTB-{orderRef}</span>
            </div>
          </div>
        </div>

        {/* Payment History (if recorded) */}
        {order.payments && order.payments.length > 0 && (
          <>
            <div className={styles.receiptDividerDashed} />
            <div className={styles.paymentSection}>
              <span className={styles.receiptDetailLabel}>Payment History</span>
              <div className={styles.paymentList}>
                {order.payments.map((p) => (
                  <div key={p.id} className={styles.paymentItem}>
                    <div className={styles.paymentItemMeta}>
                      <span className={styles.paymentDate}>
                        {new Date(p.timestamp).toLocaleDateString('en-NG', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </span>
                      {p.recordedByName && (
                        <span className={styles.paymentRecordedBy}>Recorded by {p.recordedByName}</span>
                      )}
                    </div>
                    <span className={styles.paymentAmount}>
                      {formatCurrency(p.amount, shop?.currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        <div className={styles.receiptDividerDashed} />

        {/* Dual Branding & Trust Endorsement (OPay-inspired trust footer) */}
        <div className={styles.receiptTrustEndorsement}>
          <div className={styles.receiptEndorsementHeader}>
            <div className={styles.receiptPlatformBrand}>
              <svg
                className={styles.receiptPlatformLogo}
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <rect width="24" height="24" rx="6" fill="#4338CA" />
                <path d="M6 7H11V17H6V7Z" fill="#FFFFFF" fillOpacity="0.92" />
                <path d="M13 7H18V17H13V7Z" fill="#FFFFFF" fillOpacity="0.92" />
                <circle cx="12" cy="12" r="2.2" fill="#C7D2FE" />
              </svg>
              <span className={styles.receiptPlatformName}>MyStitchBook</span>
            </div>
            <div className={styles.receiptVerifiedBadge}>
              <Symbol name="verified" size={13} className={styles.receiptVerifiedCheck} />
              <span>Verified Bespoke Receipt</span>
            </div>
          </div>

          <p className={styles.receiptTrustCopy}>
            Official bespoke order & payment receipt issued by {shop?.name || 'the workshop'} via
            MyStitchBook. Recorded with digital stitch specifications and verified payment history.
          </p>

          <div className={styles.receiptTrackingBar}>
            <Symbol name="qr_code_2" size={14} className={styles.receiptTrackingQrIcon} />
            <span className={styles.receiptTrackingUrl}>
              Live tracking: {APP_CONFIG.domain}/track/{orderRef}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Scalloped Perforation */}
      <div className={styles.receiptPerforationBottom} aria-hidden="true">
        {Array.from({ length: 22 }).map((_, i) => (
          <span key={i} className={styles.perforationHoleBottom} />
        ))}
      </div>
    </div>
  );
}
