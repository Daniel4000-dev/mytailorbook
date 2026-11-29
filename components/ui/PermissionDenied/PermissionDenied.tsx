'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import Symbol from '@/components/ui/Symbol/Symbol';
import Button from '@/components/ui/Button/Button';
import { ROUTES } from '@/lib/routes';
import styles from './PermissionDenied.module.css';

interface PermissionDeniedProps {
  requiredRole?: 'owner' | 'accountant' | 'owner_or_accountant';
  title?: string;
  description?: string;
  currentRoleTitle?: string;
  shopName?: string;
  backHref?: string;
  backLabel?: string;
}

export default function PermissionDenied({
  requiredRole = 'owner',
  title,
  description,
  currentRoleTitle = 'Workshop Staff',
  shopName,
  backHref = ROUTES.production,
  backLabel = 'Go to Production Board',
}: PermissionDeniedProps) {
  const router = useRouter();

  const defaultTitle =
    requiredRole === 'accountant'
      ? 'Access Restricted to Financial Accounts'
      : requiredRole === 'owner_or_accountant'
      ? 'Access Restricted to Owners & Accountants'
      : 'Access Restricted to Workshop Owners';

  const defaultDescription =
    requiredRole === 'accountant'
      ? 'This screen contains financial payment records and registers. It is reserved for the workshop Accountant or Workshop Owner.'
      : requiredRole === 'owner_or_accountant'
      ? 'This area manages financial balances, collections, or reports, which are reserved for the Workshop Owner, Branch Manager, or Accountant.'
      : 'This section contains sensitive business operations, billing, and team management reserved for the Workshop Owner or Branch Manager.';

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.iconWrap}>
          <Symbol name="shield" size={32} className={styles.shieldIcon} />
        </div>

        <div className={styles.content}>
          <span className={styles.eyebrow}>
            {shopName ? `${shopName} · Permission Notice` : 'Permission Notice'}
          </span>
          <h2 className={styles.title}>{title || defaultTitle}</h2>
          <p className={styles.description}>{description || defaultDescription}</p>

          <div className={styles.roleNoticeBox}>
            <div className={styles.roleNoticeRow}>
              <span className={styles.roleNoticeLabel}>Your account role:</span>
              <span className={styles.roleBadge}>{currentRoleTitle}</span>
            </div>
            <p className={styles.roleNoticeHelp}>
              You are signed in as an authorized workshop team member. If your daily work requires access to this screen, please ask your Workshop Owner to update your role permissions in Staff Settings.
            </p>
          </div>
        </div>

        <div className={styles.actions}>
          <Button variant="primary" onClick={() => router.push(backHref)} fullWidth>
            <Symbol name="precision_manufacturing" size={18} />
            <span>{backLabel}</span>
          </Button>
          <Button variant="ghost" onClick={() => router.back()} fullWidth>
            <Symbol name="arrow_back" size={18} />
            <span>Go Back</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

