import { Suspense } from 'react';
import Link from 'next/link';
import {
  getOverviewStats,
  getSignupSeries,
  getAffiliatePerformance,
  getRateLimitHotspots,
  getOrganizations,
} from '@/lib/admin/queries';
import { ROUTES } from '@/lib/routes';
import Symbol from '@/components/ui/Symbol/Symbol';
import AdminModeFilter from './AdminModeFilter';
import SignupChart from './SignupChart';
import styles from './page.module.css';

function formatNaira(amount: number) {
  return `₦${amount.toLocaleString('en-NG')}`;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-NG', { year: 'numeric', month: 'short', day: 'numeric' });
}

export default async function AdminOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const { mode = 'all' } = await searchParams;

  const [stats, signupSeries, affiliates, hotspots, recentShopsData] = await Promise.all([
    getOverviewStats(),
    getSignupSeries(30),
    getAffiliatePerformance(),
    getRateLimitHotspots(),
    getOrganizations({ page: 1, pageSize: 8 }),
  ]);

  const conversionRate =
    stats.totalShops > 0 ? Math.round((stats.premiumCount / stats.totalShops) * 100) : 0;

  const visibleShops =
    mode === 'all'
      ? recentShopsData.rows.slice(0, 6)
      : recentShopsData.rows
          .filter((s) => (s.businessMode || 'bespoke') === mode)
          .slice(0, 6);

  const cards = [
    {
      label: 'Total Organizations',
      value: stats.totalOrganizations.toLocaleString(),
      icon: 'store',
      sub: `${stats.totalShops} registered workshops`,
      href: `${ROUTES.admin}/organizations`,
    },
    {
      label: 'Active Paid Shops',
      value: stats.premiumCount.toLocaleString(),
      icon: 'verified',
      sub: `${stats.freeCount} on free tier`,
      href: `${ROUTES.admin}/organizations?status=active`,
      highlight: true,
    },
    {
      label: 'Shop Mode Mix',
      value: `${stats.bespokeShopsCount} / ${stats.rtwShopsCount} / ${stats.hybridShopsCount}`,
      icon: 'layers',
      sub: 'Bespoke / RTW / Hybrid',
      href: `${ROUTES.admin}/organizations`,
    },
    {
      label: 'Garment Orders',
      value: stats.totalOrders.toLocaleString(),
      icon: 'checkroom',
      sub: `${stats.ordersLast30d.toLocaleString()} in last 30d`,
    },
    {
      label: 'Customer Directory',
      value: stats.totalCustomers.toLocaleString(),
      icon: 'group',
      sub: 'Clients across all shops',
      href: `${ROUTES.admin}/organizations`,
    },
    {
      label: 'New Signups (7d / 30d)',
      value: `${stats.signups7d} / ${stats.signups30d}`,
      icon: 'bolt',
      sub: 'Verified onboarding rate',
      href: `${ROUTES.admin}/active-users`,
    },
  ];

  return (
    <div className={styles.container}>
      {/* ── Executive Hero Command Band ── */}
      <section className={styles.heroBand}>
        <div className={styles.heroTop}>
          <div className={styles.titleArea}>
            <span className={styles.heroEyebrow}>Platform Control Tower</span>
            <h1 className={styles.heading}>Platform Command Center</h1>
            <p className={styles.subheading}>
              Real-time multi-tenant telemetry across bespoke, ready-to-wear, and hybrid fashion houses.
            </p>
          </div>

          <div className={styles.heroActions}>
            <Link href={`${ROUTES.admin}/organizations`} className={styles.heroPrimaryBtn}>
              <Symbol name="store" size={15} />
              <span>Manage Shops</span>
            </Link>
            <Link href={ROUTES.adminBroadcasts} className={styles.heroSecondaryBtn}>
              <Symbol name="campaign" size={15} />
              <span>Broadcast</span>
            </Link>
          </div>
        </div>

        <div className={styles.heroMetrics}>
          <div className={styles.heroMetricItem}>
            <span className={styles.heroMetricLabel}>Estimated MRR</span>
            <span className={styles.heroMetricValue}>{formatNaira(stats.mrrEstimateNgn)}</span>
            <span className={styles.heroMetricSub}>
              {stats.premiumCount} paid · {stats.freeCount} free shops
            </span>
          </div>
          <div className={styles.heroMetricItem}>
            <span className={styles.heroMetricLabel}>Revenue (Last 30d)</span>
            <span className={styles.heroMetricValue}>{formatNaira(stats.revenueLast30dNgn)}</span>
            <span className={styles.heroMetricSub}>
              {stats.cancellations30d} cancellations in 30d
            </span>
          </div>
          <div className={styles.heroMetricItem}>
            <span className={styles.heroMetricLabel}>Premium Conversion</span>
            <span className={styles.heroMetricValue}>{conversionRate}%</span>
            <span className={styles.heroMetricSub}>
              {stats.totalShops.toLocaleString()} total workshops
            </span>
          </div>
        </div>
      </section>

      {/* ── Mode Filter Bar ── */}
      <div className={styles.filterBar}>
        <Suspense fallback={null}>
          <AdminModeFilter
            counts={{
              all: stats.totalShops,
              bespoke: stats.bespokeShopsCount,
              rtw: stats.rtwShopsCount,
              hybrid: stats.hybridShopsCount,
            }}
          />
        </Suspense>
      </div>

      {/* ── Operational KPI Bento Grid ── */}
      <div className={styles.cardGrid}>
        {cards.map((card) => {
          const content = (
            <div key={card.label} className={styles.card}>
              <div className={styles.cardTop}>
                <span className={styles.cardLabel}>{card.label}</span>
                <div className={styles.cardIcon}>
                  <Symbol name={card.icon} size={16} />
                </div>
              </div>
              <span className={styles.cardValue}>{card.value}</span>
              <span className={`${styles.cardMeta} ${card.highlight ? styles.highlightMeta : ''}`}>
                {card.sub}
              </span>
            </div>
          );

          if (card.href) {
            return (
              <Link key={card.label} href={card.href} className={styles.cardLinkWrap}>
                {content}
              </Link>
            );
          }
          return content;
        })}
      </div>

      {/* ── Registered Tailor Shops & Overrides ── */}
      <section className={styles.section}>
        <div className={styles.sectionHeadingRow}>
          <div>
            <h2 className={styles.sectionHeading}>Registered Tailor Shops & Overrides</h2>
            <p className={styles.sectionHint}>
              Select any tailor shop to switch operational modes, grant VIP comped access, or inspect streaks.
            </p>
          </div>
          <Link
            href={mode !== 'all' ? `${ROUTES.admin}/organizations?mode=${mode}` : `${ROUTES.admin}/organizations`}
            className={styles.sectionLink}
          >
            <span>View All {stats.totalOrganizations} Shops</span>
            <Symbol name="arrow_forward" size={14} />
          </Link>
        </div>

        {visibleShops.length === 0 ? (
          <p className={styles.empty}>
            {mode === 'all'
              ? 'No tailor shops registered yet.'
              : `No recent tailor shops match the "${mode}" mode filter.`}
          </p>
        ) : (
          <>
            {/* Desktop Table (>= 768px) */}
            <div className={`${styles.tableWrap} ${styles.desktopOnlyTable}`}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Tailor Shop</th>
                    <th>Operating Mode</th>
                    <th>Owner</th>
                    <th>Subscription</th>
                    <th>Clients</th>
                    <th>Orders</th>
                    <th>Joined</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleShops.map((shop) => {
                    const modeClass =
                      shop.businessMode === 'rtw'
                        ? styles.modeBadgeRtw
                        : shop.businessMode === 'hybrid'
                        ? styles.modeBadgeHybrid
                        : styles.modeBadgeBespoke;

                    return (
                      <tr key={shop.id}>
                        <td>
                          <Link href={`/admin/organizations/${shop.id}`} prefetch={false} className={styles.rowLink}>
                            {shop.name}
                          </Link>
                        </td>
                        <td>
                          <span className={modeClass}>
                            {shop.businessMode === 'rtw' ? 'Ready-to-Wear' : shop.businessMode === 'hybrid' ? 'Hybrid' : 'Bespoke'}
                          </span>
                        </td>
                        <td className={styles.mutedCell}>{shop.ownerEmail || '—'}</td>
                        <td>
                          <span className={shop.subscriptionStatus === 'active' ? styles.badgeActive : styles.badgeInactive}>
                            {shop.subscriptionStatus === 'active' ? 'Active Premium' : shop.subscriptionStatus || 'Free'}
                          </span>
                        </td>
                        <td className={styles.numCell}>{shop.customerCount}</td>
                        <td className={styles.numCell}>{shop.orderCount}</td>
                        <td className={styles.mutedCell}>{formatDate(shop.createdAt)}</td>
                        <td>
                          <Link href={`/admin/organizations/${shop.id}`} prefetch={false} className={styles.manageLink}>
                            <Symbol name="tune" size={12} />
                            <span>Manage</span>
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards (< 768px) */}
            <div className={styles.mobileCardList}>
              {visibleShops.map((shop) => {
                const modeClass =
                  shop.businessMode === 'rtw'
                    ? styles.modeBadgeRtw
                    : shop.businessMode === 'hybrid'
                    ? styles.modeBadgeHybrid
                    : styles.modeBadgeBespoke;

                return (
                  <Link
                    key={shop.id}
                    href={`/admin/organizations/${shop.id}`}
                    prefetch={false}
                    className={styles.mobileShopCard}
                  >
                    <div className={styles.mobileCardTop}>
                      <div className={styles.mobileCardTitleWrap}>
                        <span className={styles.mobileCardTitle}>{shop.name}</span>
                        <span className={styles.mobileCardEmail}>{shop.ownerEmail || 'No owner email'}</span>
                      </div>
                      <span className={shop.subscriptionStatus === 'active' ? styles.badgeActive : styles.badgeInactive}>
                        {shop.subscriptionStatus === 'active' ? 'Premium' : shop.subscriptionStatus || 'Free'}
                      </span>
                    </div>
                    <div className={styles.mobileCardMetaRow}>
                      <span className={modeClass}>
                        {shop.businessMode === 'rtw' ? 'RTW' : shop.businessMode === 'hybrid' ? 'Hybrid' : 'Bespoke'}
                      </span>
                      <span className={styles.mobileMetaStat}>{shop.customerCount} clients</span>
                      <span className={styles.mobileMetaStat}>{shop.orderCount} orders</span>
                      <span className={styles.mobileMetaStat}>{formatDate(shop.createdAt)}</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* ── 30-Day Growth Trajectory ── */}
      <section className={styles.section}>
        <div className={styles.sectionHeadingRow}>
          <div>
            <h2 className={styles.sectionHeading}>New Workshop Signups — Last 30 Days</h2>
            <p className={styles.sectionHint}>Daily organization registrations from onboarding</p>
          </div>
          <Link href={`${ROUTES.admin}/active-users`} className={styles.sectionLink}>
            <span>View Live DAU/MAU</span>
            <Symbol name="arrow_forward" size={14} />
          </Link>
        </div>
        <SignupChart data={signupSeries} />
      </section>

      {/* ── Secondary Split: Affiliates & Rate-Limit Hotspots ── */}
      <div className={styles.splitGrid}>
        <section className={styles.section}>
          <div className={styles.sectionHeadingRow}>
            <div>
              <h2 className={styles.sectionHeading}>Affiliate & Referral Partners</h2>
              <p className={styles.sectionHint}>Top promoters driving workshop registrations</p>
            </div>
            <Link href={`${ROUTES.admin}/affiliates`} className={styles.sectionLink}>
              <span>Manage Links</span>
              <Symbol name="arrow_forward" size={14} />
            </Link>
          </div>

          {affiliates.length === 0 ? (
            <p className={styles.empty}>No affiliate partners registered yet.</p>
          ) : (
            <>
              <div className={`${styles.tableWrap} ${styles.desktopOnlyTable}`}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Partner</th>
                      <th>Code</th>
                      <th>Signups</th>
                      <th>Paid</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {affiliates.map((a) => (
                      <tr key={a.id}>
                        <td><strong>{a.name}</strong></td>
                        <td><code className={styles.codePill}>{a.code}</code></td>
                        <td className={styles.numCell}>{a.signups}</td>
                        <td className={styles.numCell}>{a.premiumConversions}</td>
                        <td>
                          <span className={a.active ? styles.badgeActive : styles.badgeInactive}>
                            {a.active ? 'Active' : 'Paused'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className={styles.mobileCardList}>
                {affiliates.map((a) => (
                  <div key={a.id} className={styles.mobileSimpleCard}>
                    <div className={styles.mobileCardTop}>
                      <strong>{a.name}</strong>
                      <span className={a.active ? styles.badgeActive : styles.badgeInactive}>
                        {a.active ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    <div className={styles.mobileCardMetaRow}>
                      <code className={styles.codePill}>{a.code}</code>
                      <span className={styles.mobileMetaStat}>{a.signups} shops</span>
                      <span className={styles.mobileMetaStat}>{a.premiumConversions} paid</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHeadingRow}>
            <div>
              <h2 className={styles.sectionHeading}>Rate-Limit Hotspots (24h)</h2>
              <p className={styles.sectionHint}>
                High-frequency IPs hitting public lookbook & order-tracking endpoints
              </p>
            </div>
            <Link href={`${ROUTES.admin}/activity`} className={styles.sectionLink}>
              <span>Audit Logs</span>
              <Symbol name="arrow_forward" size={14} />
            </Link>
          </div>

          {hotspots.length === 0 ? (
            <p className={styles.empty}>Zero abuse or rate-limit violations recorded in the last 24 hours.</p>
          ) : (
            <>
              <div className={`${styles.tableWrap} ${styles.desktopOnlyTable}`}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Target Endpoint / Origin Key</th>
                      <th>Hits (24h)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hotspots.map((h) => (
                      <tr key={h.key}>
                        <td><code className={styles.codePill}>{h.key}</code></td>
                        <td className={styles.numCell}><strong>{h.hits.toLocaleString()}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className={styles.mobileCardList}>
                {hotspots.map((h) => (
                  <div key={h.key} className={styles.mobileSimpleCard}>
                    <code className={styles.codePill}>{h.key}</code>
                    <span className={styles.mobileMetaStat}>
                      <strong>{h.hits.toLocaleString()}</strong> hits
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
