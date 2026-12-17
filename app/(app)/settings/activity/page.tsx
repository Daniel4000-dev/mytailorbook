'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useData } from '@/contexts/DataContext';
import { useIsDesktop } from '@/lib/hooks/useIsDesktop';
import { getAuditLogAction } from '@/app/actions';
import { BUSINESS_MONTHLY_PRICE_NGN, hasBusinessAccess } from '@/lib/subscription';
import PageLayout from '@/components/layout/PageLayout/PageLayout';
import TopBar from '@/components/layout/TopBar/TopBar';
import Button from '@/components/ui/Button/Button';
import EmptyState from '@/components/ui/EmptyState/EmptyState';
import Symbol from '@/components/ui/Symbol/Symbol';
import type { AuditLogEntry } from '@/lib/types';
import { formatCurrency } from '@/lib/formatters';
import { ROUTES } from '@/lib/routes';
import styles from './page.module.css';

const ACTION_LABELS: Record<string, string> = {
  'order.status_changed': 'moved an order',
  'order.updated': 'edited an order',
  'order.deleted': 'deleted an order',
  'payment.recorded': 'recorded a payment',
  'customer.deleted': 'deleted a customer',
  'staff.created': 'added a staff member',
  'staff.deleted': 'deleted their staff account',
  'staff.password_reset': "reset a staff member's password",
  'shop.deleted': 'deleted the shop',
};

function describeEntry(entry: AuditLogEntry, currency?: string): string {
  const label = ACTION_LABELS[entry.action] || entry.action;
  const diff = entry.diff || {};
  if (entry.action === 'order.status_changed') return `moved an order from ${diff.fromStatus} to ${diff.toStatus}`;
  if (entry.action === 'payment.recorded' && diff.amount) return `recorded a payment of ${formatCurrency(Number(diff.amount), currency)}`;
  if (entry.action === 'order.deleted' && diff.customerName) return `deleted ${diff.customerName}'s order`;
  if (entry.action === 'customer.deleted' && diff.customerName) return `deleted customer ${diff.customerName}`;
  if (entry.action === 'staff.created' && diff.staffName) return `added staff member ${diff.staffName}`;
  if (entry.action === 'staff.deleted' && diff.staffName) return `deleted staff account ${diff.staffName}`;
  if (entry.action === 'staff.password_reset' && diff.staffName) return `reset ${diff.staffName}'s password`;
  if (entry.action === 'shop.deleted' && diff.shopName) return `deleted the shop "${diff.shopName}"`;
  return label;
}

export default function ActivityLogPage() {
  const router = useRouter();
  const { currentShop, shops } = useData();
  const billingShop = (shops ?? []).find((s) => s.isPrimary) ?? currentShop;
  const isBusiness = hasBusinessAccess(billingShop);
  const isDesktop = useIsDesktop();
  const [entries, setEntries] = useState<AuditLogEntry[] | null>(null);

  useEffect(() => {
    if (!currentShop?.id || !isBusiness) {
      setEntries([]);
      return;
    }
    getAuditLogAction(currentShop.id).then((result) => {
      if (!result || 'error' in result) {
        setEntries([]);
        return;
      }
      setEntries(result);
    }).catch(() => setEntries([]));
  }, [currentShop?.id, isBusiness]);

  return (
    <PageLayout
      width={isDesktop ? 'full' : 'narrow'}
      header={
        !isDesktop ? (
          <TopBar
            title="Activity Log"
            showBack
            onBack={() => router.push(ROUTES.settings)}
          />
        ) : undefined
      }
    >
      {isDesktop ? (
        <header className={styles.desktopHeader}>
          <div>
            <div className={styles.desktopTitleRow}>
              <h1 className={styles.desktopTitle}>Activity Log</h1>
              {isBusiness && entries && (
                <span className={styles.countPill}>{entries.length} events</span>
              )}
            </div>
            <p className={styles.desktopSubtitle}>
              Recent workshop audit trail — who made each change, and when.
            </p>
          </div>
        </header>
      ) : (
        <p className={styles.intro}>Recent account activity — who did what, and when.</p>
      )}

      {!isBusiness ? (
        <div
          data-testid="activity-business-gate"
          style={{
            background: 'var(--sf-bg-surface-elevated)',
            border: '1px solid var(--sf-border-light)',
            borderRadius: '16px',
            padding: '32px 24px',
            maxWidth: isDesktop ? '640px' : undefined,
            margin: isDesktop ? '12px auto' : undefined,
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
            textAlign: 'center',
            alignItems: 'center',
          }}
        >
          <Symbol name="verified_user" size={32} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <h2 style={{ margin: 0, fontSize: '18px', color: 'var(--sf-text-primary)' }}>
              Anti-Theft Activity Log is a Business Feature
            </h2>
            <p style={{ margin: 0, fontSize: '14px', color: 'var(--sf-text-secondary)', lineHeight: 1.5 }}>
              Track every payment recorded, price edit, order deletion, and staff change across your workshop on Bespoke Business (₦{BUSINESS_MONTHLY_PRICE_NGN.toLocaleString()}/mo).
            </p>
          </div>
          <Button variant="primary" onClick={() => router.push(ROUTES.settingsBilling)}>
            Upgrade to Business
          </Button>
        </div>
      ) : entries === null ? (
        <p className={styles.intro}>Loading…</p>
      ) : entries.length === 0 ? (
        <EmptyState icon={<Symbol name="history" size={40} />} title="No activity yet" description="Actions taken on your shop will show up here." />
      ) : (
        <div className={styles.card}>
          {isDesktop && (
            <div className={styles.cardHeader}>
              <span>Event &amp; Team Member</span>
              <span>Timestamp</span>
            </div>
          )}
          {entries.map((entry) => (
            <div key={entry.id} className={styles.row}>
              <div className={styles.rowMain}>
                <span className={styles.actorName}>{entry.actorName}</span>{' '}
                <span className={styles.description}>{describeEntry(entry, currentShop?.currency)}</span>
              </div>
              <span className={styles.timestamp}>{new Date(entry.createdAt).toLocaleString('en-NG', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
            </div>
          ))}
        </div>
      )}
    </PageLayout>
  );
}
