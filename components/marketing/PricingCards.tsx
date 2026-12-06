'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  FREE_MONTHLY_ORDER_LIMIT,
  PREMIUM_MONTHLY_PRICE_NGN,
  PREMIUM_YEARLY_PRICE_NGN,
} from '@/lib/subscription';
import { ROUTES } from '@/lib/routes';
import styles from './marketing.module.css';

interface PricingCardsProps {
  showToggle?: boolean;
  showTrustBar?: boolean;
  showPricingPageLink?: boolean;
}

export function PricingCards({
  showToggle = false,
  showTrustBar = false,
  showPricingPageLink = false,
}: PricingCardsProps) {
  const [billingInterval, setBillingInterval] = useState<'monthly' | 'yearly'>('monthly');

  const isYearly = billingInterval === 'yearly';
  const premiumDisplayPrice = isYearly
    ? `₦${PREMIUM_YEARLY_PRICE_NGN.toLocaleString('en-NG')}`
    : `₦${PREMIUM_MONTHLY_PRICE_NGN.toLocaleString('en-NG')}`;
  const premiumPeriod = isYearly ? ' / year' : ' / month';

  return (
    <div>
      {showTrustBar ? (
        <div className={styles.planTrust}>
          <span>∞ Unlimited customers</span>
          <span>✓ Your data is never locked</span>
          <span>✓ No card required to start free</span>
        </div>
      ) : null}

      {showToggle ? (
        <div className={styles.billingSwitchWrap}>
          <div className={styles.billingSwitch} role="group" aria-label="Billing period">
            <button
              type="button"
              aria-pressed={!isYearly}
              onClick={() => setBillingInterval('monthly')}
            >
              Monthly
            </button>
            <button
              type="button"
              aria-pressed={isYearly}
              onClick={() => setBillingInterval('yearly')}
            >
              Yearly <small>Save 2 months</small>
            </button>
          </div>
        </div>
      ) : null}

      <div className={styles.pricingGrid}>
        <article className={styles.priceCard}>
          <span className={styles.planTag}>Start here</span>
          <h3>Free</h3>
          <div className={styles.price}>
            ₦0<small> / forever</small>
          </div>
          <p>Run your workshop without a card or trial countdown.</p>
          <ul className={styles.priceList}>
            <li>Unlimited customers</li>
            <li>Unlimited custom styles</li>
            <li>{FREE_MONTHLY_ORDER_LIMIT} orders per month</li>
            <li>Offline mode</li>
            <li>Receipts, tracking link, and public portfolio</li>
            {showToggle ? <li className={styles.excluded}>No staff accounts</li> : null}
            {showToggle ? <li className={styles.excluded}>No business analytics</li> : null}
          </ul>
          <Link href={ROUTES.signup} className={`${styles.button} ${styles.buttonSecondary}`}>
            Start free
          </Link>
        </article>

        <article className={`${styles.priceCard} ${styles.priceCardRecommended}`}>
          <span className={styles.planTag}>For growing shops</span>
          <h3>Premium</h3>
          <div className={styles.price}>
            {premiumDisplayPrice}
            <small>{premiumPeriod}</small>
          </div>
          <p>For shops that have genuinely outgrown the free tier.</p>
          <ul className={styles.priceList}>
            <li>Everything in Free</li>
            <li>Unlimited orders</li>
            <li>Staff accounts &amp; role-based access</li>
            <li>Business insights &amp; financial reports</li>
            <li>Public-page badge removed</li>
            <li>Priority support</li>
          </ul>
          <Link href={ROUTES.signup} className={styles.button}>
            {showToggle ? 'Go Premium' : 'Explore Premium'}
          </Link>
        </article>
      </div>

      {showPricingPageLink ? (
        <p className={styles.pricingFootnote}>
          See full plan details on the <Link href={ROUTES.pricing}>pricing page</Link>.
        </p>
      ) : (
        <p className={styles.pricingFootnote}>
          Annual billing: ₦{PREMIUM_YEARLY_PRICE_NGN.toLocaleString('en-NG')} per year (save 2 months).
        </p>
      )}
    </div>
  );
}

