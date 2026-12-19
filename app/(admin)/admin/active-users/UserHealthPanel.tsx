'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import Symbol from '@/components/ui/Symbol/Symbol';
import WhatsappIcon from '@/components/ui/WhatsappIcon/WhatsappIcon';
import { getWhatsAppLink } from '@/lib/formatters';
import { ROUTES } from '@/lib/routes';
import type {
  EstablishedUserHealthItem,
  NewUserOnboardingItem,
  UserHealthTelemetry,
} from '@/lib/admin/engagementTypes';
import styles from './UserHealthPanel.module.css';

interface UserHealthPanelProps {
  userHealth?: UserHealthTelemetry;
  searchQuery?: string;
  onTriggerNudge: (target: { shopId: string; shopName: string; title: string; message: string }) => void;
}

function buildWhatsAppHref(phone: string | null | undefined, message: string): string {
  if (phone && phone.trim().length > 4) {
    return getWhatsAppLink(phone, message);
  }
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export default function UserHealthPanel({
  userHealth,
  searchQuery = '',
  onTriggerNudge,
}: UserHealthPanelProps) {
  const [newFilter, setNewFilter] = useState<'stuck' | 'all' | 'activated'>('stuck');
  const [estFilter, setEstFilter] = useState<'needs_care' | 'all' | 'healthy'>('needs_care');

  const q = searchQuery.trim().toLowerCase();

  const newUsers = useMemo(() => {
    const list = userHealth?.newUsers || [];
    return list.filter((u) => {
      if (q && !u.shopName.toLowerCase().includes(q) && !u.stuckSummary.toLowerCase().includes(q)) {
        return false;
      }
      if (newFilter === 'stuck') return u.activationStage !== 'activated';
      if (newFilter === 'activated') return u.activationStage === 'activated';
      return true;
    });
  }, [userHealth?.newUsers, newFilter, q]);

  const establishedUsers = useMemo(() => {
    const list = userHealth?.establishedUsers || [];
    return list.filter((u) => {
      if (q && !u.shopName.toLowerCase().includes(q) && !u.healthNote.toLowerCase().includes(q)) {
        return false;
      }
      if (estFilter === 'needs_care') {
        return u.healthStatus === 'cooling_down' || u.healthStatus === 'dormant';
      }
      if (estFilter === 'healthy') {
        return u.healthStatus === 'growing' || u.healthStatus === 'steady';
      }
      return true;
    });
  }, [userHealth?.establishedUsers, estFilter, q]);

  const newSummary = userHealth?.newUsersSummary || {
    totalNew30d: 0,
    withCustomers: 0,
    withOrders: 0,
    activated: 0,
    stuckCount: 0,
    activationRatePct: 0,
  };

  const estSummary = userHealth?.establishedSummary || {
    totalEstablished: 0,
    growingCount: 0,
    steadyCount: 0,
    coolingDownCount: 0,
    dormantCount: 0,
  };

  const renderMilestone = (label: string, done: boolean) => (
    <span className={`${styles.milestoneChip} ${done ? styles.milestoneChipDone : ''}`}>
      <Symbol name={done ? 'check' : 'close'} size={11} />
      <span>{label}</span>
    </span>
  );

  const renderNewStageBadge = (item: NewUserOnboardingItem) => {
    if (item.activationStage === 'activated') {
      return <span className={`${styles.statusBadge} ${styles.badgeActivated}`}>Activated</span>;
    }
    if (item.activationStage === 'stuck_no_customers') {
      return <span className={`${styles.statusBadge} ${styles.badgeStuck}`}>Stuck · No Clients</span>;
    }
    if (item.activationStage === 'stuck_no_orders') {
      return <span className={`${styles.statusBadge} ${styles.badgeStuck}`}>Stuck · No Orders</span>;
    }
    return <span className={`${styles.statusBadge} ${styles.badgeStuck}`}>Stuck · No Stage/Pay</span>;
  };

  const renderHealthBadge = (item: EstablishedUserHealthItem) => {
    if (item.healthStatus === 'cooling_down') {
      return <span className={`${styles.statusBadge} ${styles.badgeCooling}`}>Cooling Down</span>;
    }
    if (item.healthStatus === 'dormant') {
      return <span className={`${styles.statusBadge} ${styles.badgeDormant}`}>Dormant</span>;
    }
    if (item.healthStatus === 'growing') {
      return <span className={`${styles.statusBadge} ${styles.badgeGrowing}`}>Growing</span>;
    }
    return <span className={`${styles.statusBadge} ${styles.badgeSteady}`}>Steady</span>;
  };

  return (
    <div className={styles.wrap}>
      {/* ── COHORT 1: NEW USERS ACTIVATION FUNNEL (LAST 30 DAYS) ── */}
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <div>
            <h3 className={styles.sectionTitle}>New Users Activation Funnel (Last 30 Days)</h3>
            <p className={styles.sectionSub}>
              See exactly where new tailors drop off so you can reach out on WhatsApp and help them activate.
            </p>
          </div>
          <div className={styles.filterBar} role="tablist" aria-label="Filter new users">
            <button
              type="button"
              role="tab"
              aria-selected={newFilter === 'stuck'}
              className={`${styles.filterPill} ${newFilter === 'stuck' ? styles.filterPillActive : ''}`}
              onClick={() => setNewFilter('stuck')}
            >
              Needs Help ({newSummary.stuckCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={newFilter === 'all'}
              className={`${styles.filterPill} ${newFilter === 'all' ? styles.filterPillActive : ''}`}
              onClick={() => setNewFilter('all')}
            >
              All New ({newSummary.totalNew30d})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={newFilter === 'activated'}
              className={`${styles.filterPill} ${newFilter === 'activated' ? styles.filterPillActive : ''}`}
              onClick={() => setNewFilter('activated')}
            >
              Activated ({newSummary.activated})
            </button>
          </div>
        </div>

        <div className={styles.funnelGrid}>
          <div className={styles.funnelCard}>
            <span className={styles.funnelLabel}>1. Signed Up (30d)</span>
            <span className={styles.funnelValue}>{newSummary.totalNew30d}</span>
            <span className={styles.funnelMeta}>New workshops joined</span>
          </div>
          <div className={styles.funnelCard}>
            <span className={styles.funnelLabel}>2. Added First Client</span>
            <span className={styles.funnelValue}>{newSummary.withCustomers}</span>
            <span className={styles.funnelMeta}>
              {newSummary.totalNew30d > 0
                ? `${Math.round((newSummary.withCustomers / newSummary.totalNew30d) * 100)}% of signups`
                : '0% of signups'}
            </span>
          </div>
          <div className={styles.funnelCard}>
            <span className={styles.funnelLabel}>3. Created First Order</span>
            <span className={styles.funnelValue}>{newSummary.withOrders}</span>
            <span className={styles.funnelMeta}>
              {newSummary.totalNew30d > 0
                ? `${Math.round((newSummary.withOrders / newSummary.totalNew30d) * 100)}% of signups`
                : '0% of signups'}
            </span>
          </div>
          <div className={`${styles.funnelCard} ${newSummary.activationRatePct >= 40 ? styles.funnelCardGood : styles.funnelCardWarn}`}>
            <span className={styles.funnelLabel}>4. Activated</span>
            <span className={styles.funnelValue}>{newSummary.activated}</span>
            <span className={styles.funnelMeta}>{newSummary.activationRatePct}% activation rate</span>
          </div>
        </div>

        {newUsers.length === 0 ? (
          <div className={styles.emptyBox}>
            {newFilter === 'stuck'
              ? 'All recent signups have activated cleanly.'
              : 'No new workshops in the last 30 days match this filter.'}
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Workshop</th>
                  <th>Milestones</th>
                  <th>Status</th>
                  <th>Assist</th>
                </tr>
              </thead>
              <tbody>
                {newUsers.map((item) => (
                  <tr key={item.shopId}>
                    <td>
                      <Link href={`${ROUTES.admin}/organizations/${item.orgId}`} className={styles.shopLink}>
                        {item.shopName}
                      </Link>
                      <span className={styles.subLine}>
                        Joined {item.daysSinceSignup === 0 ? 'today' : `${item.daysSinceSignup}d ago`} · {item.subscriptionStatus}
                      </span>
                    </td>
                    <td>
                      <div className={styles.milestonesRow}>
                        {renderMilestone(`Clients (${item.customersCount})`, item.hasCustomers)}
                        {renderMilestone(`Orders (${item.ordersCount})`, item.hasOrders)}
                        {renderMilestone('Stage', item.hasProgressedOrder)}
                        {renderMilestone(`Pay (${item.paymentsCount})`, item.hasPayments)}
                      </div>
                      <span className={styles.subLine}>{item.stuckSummary}</span>
                    </td>
                    <td>{renderNewStageBadge(item)}</td>
                    <td>
                      <div className={styles.actionsRow}>
                        <a
                          href={buildWhatsAppHref(item.shopPhone, item.suggestedWhatsAppText)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.whatsappBtn}
                          title={item.shopPhone ? `WhatsApp ${item.shopName}` : 'Share check-in via WhatsApp'}
                        >
                          <WhatsappIcon size={13} />
                          <span>WhatsApp</span>
                        </a>
                        <button
                          type="button"
                          className={styles.nudgeBtn}
                          onClick={() =>
                            onTriggerNudge({
                              shopId: item.shopId,
                              shopName: item.shopName,
                              title: 'Need a hand getting started?',
                              message: item.suggestedWhatsAppText,
                            })
                          }
                        >
                          <Symbol name="notifications" size={13} />
                          <span>Nudge</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ── COHORT 2: ESTABLISHED USERS HEALTH (> 14 DAYS TENURE) ── */}
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <div>
            <h3 className={styles.sectionTitle}>Established Workshops Health (&gt; 14 Days)</h3>
            <p className={styles.sectionSub}>
              Track lifetime output and spot previously active shops cooling down before they churn.
            </p>
          </div>
          <div className={styles.filterBar} role="tablist" aria-label="Filter established workshops">
            <button
              type="button"
              role="tab"
              aria-selected={estFilter === 'needs_care'}
              className={`${styles.filterPill} ${estFilter === 'needs_care' ? styles.filterPillActive : ''}`}
              onClick={() => setEstFilter('needs_care')}
            >
              Needs Care ({estSummary.coolingDownCount + estSummary.dormantCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={estFilter === 'all'}
              className={`${styles.filterPill} ${estFilter === 'all' ? styles.filterPillActive : ''}`}
              onClick={() => setEstFilter('all')}
            >
              All Established ({estSummary.totalEstablished})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={estFilter === 'healthy'}
              className={`${styles.filterPill} ${estFilter === 'healthy' ? styles.filterPillActive : ''}`}
              onClick={() => setEstFilter('healthy')}
            >
              Healthy ({estSummary.growingCount + estSummary.steadyCount})
            </button>
          </div>
        </div>

        <div className={styles.funnelGrid}>
          <div className={`${styles.funnelCard} ${styles.funnelCardWarn}`}>
            <span className={styles.funnelLabel}>Cooling Down</span>
            <span className={styles.funnelValue}>{estSummary.coolingDownCount}</span>
            <span className={styles.funnelMeta}>50%+ drop vs prior week</span>
          </div>
          <div className={`${styles.funnelCard} ${styles.funnelCardDanger}`}>
            <span className={styles.funnelLabel}>Dormant (14d+)</span>
            <span className={styles.funnelValue}>{estSummary.dormantCount}</span>
            <span className={styles.funnelMeta}>No recent activity</span>
          </div>
          <div className={`${styles.funnelCard} ${styles.funnelCardGood}`}>
            <span className={styles.funnelLabel}>Growing</span>
            <span className={styles.funnelValue}>{estSummary.growingCount}</span>
            <span className={styles.funnelMeta}>More active than last week</span>
          </div>
          <div className={styles.funnelCard}>
            <span className={styles.funnelLabel}>Steady</span>
            <span className={styles.funnelValue}>{estSummary.steadyCount}</span>
            <span className={styles.funnelMeta}>Consistent weekly usage</span>
          </div>
        </div>

        {establishedUsers.length === 0 ? (
          <div className={styles.emptyBox}>No established workshops match this filter.</div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Workshop</th>
                  <th>Lifetime Output</th>
                  <th>7d vs Prior 7d</th>
                  <th>Health</th>
                  <th>Assist</th>
                </tr>
              </thead>
              <tbody>
                {establishedUsers.map((item) => (
                  <tr key={item.shopId}>
                    <td>
                      <Link href={`${ROUTES.admin}/organizations/${item.orgId}`} className={styles.shopLink}>
                        {item.shopName}
                      </Link>
                      <span className={styles.subLine}>
                        {item.tenureDays}d tenure · {item.subscriptionStatus}
                      </span>
                    </td>
                    <td>
                      <strong>{item.totalOrders}</strong> orders ({item.deliveredOrders} delivered)
                      <span className={styles.subLine}>
                        {item.totalCustomers} clients · {item.totalPayments} payments
                      </span>
                    </td>
                    <td>
                      <strong>{item.actionsLast7d}</strong> / {item.actionsPrev7d}
                      <span className={styles.subLine}>{item.healthNote}</span>
                    </td>
                    <td>{renderHealthBadge(item)}</td>
                    <td>
                      <div className={styles.actionsRow}>
                        <a
                          href={buildWhatsAppHref(item.shopPhone, item.suggestedWhatsAppText)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.whatsappBtn}
                          title={item.shopPhone ? `WhatsApp ${item.shopName}` : 'Share check-in via WhatsApp'}
                        >
                          <WhatsappIcon size={13} />
                          <span>WhatsApp</span>
                        </a>
                        <button
                          type="button"
                          className={styles.nudgeBtn}
                          onClick={() =>
                            onTriggerNudge({
                              shopId: item.shopId,
                              shopName: item.shopName,
                              title: 'Checking in on your workshop',
                              message: item.suggestedWhatsAppText,
                            })
                          }
                        >
                          <Symbol name="notifications" size={13} />
                          <span>Nudge</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ── COHORT 3: UPGRADE DRIVERS (WHAT NUDGED USERS TO PRO/BUSINESS) ── */}
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <div>
            <h3 className={styles.sectionTitle}>Upgrade Drivers (What Nudged Users to Pro)</h3>
            <p className={styles.sectionSub}>
              Tracks which feature limit or gate prompted workshops to start a trial or paid subscription.
            </p>
          </div>
        </div>

        {!userHealth?.upgradeDrivers || userHealth.upgradeDrivers.length === 0 ? (
          <div className={styles.emptyBox}>
            No attributed upgrade events recorded yet. Triggers will populate automatically as shops hit Pro gates or start checkout.
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Trigger Point</th>
                  <th>Checkout Starts</th>
                  <th>Completed Upgrades</th>
                  <th>Conversion</th>
                </tr>
              </thead>
              <tbody>
                {userHealth.upgradeDrivers.map((d) => (
                  <tr key={d.source}>
                    <td>
                      <strong>{d.label}</strong>
                      <span className={styles.subLine}>{d.source}</span>
                    </td>
                    <td>{d.intents}</td>
                    <td>
                      <strong>{d.conversions}</strong>
                    </td>
                    <td>
                      <span
                        className={`${styles.statusBadge} ${
                          d.conversionRatePct >= 40 ? styles.badgeActivated : styles.badgeSteady
                        }`}
                      >
                        {d.conversionRatePct}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {userHealth?.recentUpgrades && userHealth.recentUpgrades.length > 0 && (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Recent Converted Shop</th>
                  <th>Nudged By</th>
                  <th>Plan State</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {userHealth.recentUpgrades.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <Link href={`${ROUTES.admin}/organizations/${u.orgId}`} className={styles.shopLink}>
                        {u.shopName}
                      </Link>
                    </td>
                    <td>
                      <span className={`${styles.statusBadge} ${styles.badgeSteady}`}>{u.label}</span>
                    </td>
                    <td>{u.status}</td>
                    <td>
                      {new Date(u.createdAt).toLocaleDateString('en-NG', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
