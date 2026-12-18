'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useIsDesktop } from '@/lib/hooks/useIsDesktop';
import PageLayout from '@/components/layout/PageLayout/PageLayout';
import TopBar from '@/components/layout/TopBar/TopBar';
import Symbol from '@/components/ui/Symbol/Symbol';
import Skeleton from '@/components/ui/Skeleton/Skeleton';
import PermissionDenied from '@/components/ui/PermissionDenied/PermissionDenied';
import {
  computeShopHealth,
  SHOP_HEALTH_MIN_CUSTOMERS,
  SHOP_HEALTH_MIN_ORDERS,
} from '@/lib/shopHealth';
import { formatCurrency, getShopCurrency, getWhatsAppLink } from '@/lib/formatters';
import { ROUTES } from '@/lib/routes';
import { getStaffDisplayRole } from '@/lib/types';
import styles from './page.module.css';

export default function ShopHealthPage() {
  const router = useRouter();
  const { user, isOwner } = useAuth();
  const { currentShop, orders, customers, isLoaded } = useData();
  const isDesktop = useIsDesktop();
  const currency = getShopCurrency(currentShop);

  const report = useMemo(() => computeShopHealth(orders, customers), [orders, customers]);

  if (user && !isOwner) {
    return (
      <PageLayout
        width="narrow"
        header={
          !isDesktop ? (
            <TopBar
              title="Shop Health"
              showBack
              onBack={() => router.push(ROUTES.dashboard)}
            />
          ) : undefined
        }
      >
        <PermissionDenied
          requiredRole="owner"
          shopName={currentShop?.name}
          currentRoleTitle={getStaffDisplayRole(user)}
        />
      </PageLayout>
    );
  }

  const postureClass =
    report.posture === 'Strong'
      ? styles.postureStrong
      : report.posture === 'Steady'
        ? styles.postureSteady
        : report.posture === 'Needs Attention'
          ? styles.postureAttention
          : styles.postureRisk;

  const maxStageDays = Math.max(
    1,
    ...report.stageVelocity.stages.map((s) => s.avgDays)
  );

  const buildGhostWhatsAppUrl = (clientName: string, phone: string) => {
    const shopName = currentShop?.name || 'our workshop';
    const rawTemplate =
      currentShop?.outreachTemplate ||
      `Hello {name}, it has been a while since your last outfit with {shop}. We still have your measurements on file whenever you are ready for your next bespoke piece.`;
    const message = rawTemplate
      .replace(/\{name\}/g, clientName.split(' ')[0] || clientName)
      .replace(/\{shop\}/g, shopName);
    return getWhatsAppLink(phone, message);
  };

  const handleDragAction = () => {
    if (report.topDrag.ctaHref === '#ghost-clients') {
      const el = document.getElementById('ghost-clients');
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    router.push(report.topDrag.ctaHref);
  };

  return (
    <PageLayout
      width={isDesktop ? 'full' : 'narrow'}
      header={
        !isDesktop ? (
          <TopBar
            title="Shop Health"
            subtitle="Silent leaks & business posture"
          />
        ) : undefined
      }
    >
      <div className={styles.pageStack}>
        {isDesktop && (
          <header className={styles.desktopHeader}>
            <div>
              <div className={styles.desktopTitleRow}>
                <h1 className={styles.desktopTitle}>Shop Health</h1>
                {report.unlocked && (
                  <span className={`${styles.posturePill} ${postureClass}`}>
                    {report.posture} · {report.score}/100
                  </span>
                )}
              </div>
              <p className={styles.desktopSubtitle}>
                Spot silent revenue leaks, deposit habits, rework drain, and floor bottlenecks at a glance.
              </p>
            </div>
            {report.unlocked && (
              <div className={styles.desktopActions}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => router.push(ROUTES.collections)}
                >
                  <Symbol name="payments" size={16} />
                  <span>Collections</span>
                </button>
                <button
                  type="button"
                  className={styles.primaryBtn}
                  onClick={() => router.push(ROUTES.production)}
                >
                  <span>Open Production</span>
                  <Symbol name="chevron_right" size={16} />
                </button>
              </div>
            )}
          </header>
        )}

        {!isLoaded ? (
          <div className={styles.card}>
            <Skeleton height={110} />
            <Skeleton height={110} />
          </div>
        ) : !report.unlocked ? (
          <section className={styles.unlockCard} data-testid="shop-health-locked">
            <div className={styles.diagIcon}>
              <Symbol name="info" size={20} />
            </div>
            <h2 className={styles.unlockTitle}>Shop Health Unlocks Automatically</h2>
            <p className={styles.unlockDesc}>
              Once you log at least {SHOP_HEALTH_MIN_ORDERS} orders across {SHOP_HEALTH_MIN_CUSTOMERS} customers, MyStitchBook diagnoses your ghost clients, deposit discipline, rework rate, and floor bottlenecks automatically.
            </p>
            <div className={styles.unlockBars}>
              <div className={styles.pillarRow}>
                <div className={styles.pillarMeta}>
                  <span className={styles.pillarName}>Orders Logged</span>
                  <span className={styles.pillarScore}>
                    {Math.min(report.ordersCount, SHOP_HEALTH_MIN_ORDERS)} / {SHOP_HEALTH_MIN_ORDERS}
                  </span>
                </div>
                <div className={styles.barTrack}>
                  <div
                    className={`${styles.barFill} ${styles.barHealthy}`}
                    style={{
                      width: `${Math.min(100, Math.round((report.ordersCount / SHOP_HEALTH_MIN_ORDERS) * 100))}%`,
                    }}
                  />
                </div>
              </div>
              <div className={styles.pillarRow}>
                <div className={styles.pillarMeta}>
                  <span className={styles.pillarName}>Customers Saved</span>
                  <span className={styles.pillarScore}>
                    {Math.min(report.customersCount, SHOP_HEALTH_MIN_CUSTOMERS)} / {SHOP_HEALTH_MIN_CUSTOMERS}
                  </span>
                </div>
                <div className={styles.barTrack}>
                  <div
                    className={`${styles.barFill} ${styles.barHealthy}`}
                    style={{
                      width: `${Math.min(100, Math.round((report.customersCount / SHOP_HEALTH_MIN_CUSTOMERS) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            </div>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => router.push(ROUTES.orderNew)}
            >
              <Symbol name="add" size={16} />
              <span>Create New Order</span>
            </button>
          </section>
        ) : (
          <>
            {/* ── Top Posture Hero + #1 Drag Callout ── */}
            <div className={styles.heroGrid}>
              <section className={styles.card} data-testid="shop-health-score-card">
                <div className={styles.scoreHeader}>
                  <div>
                    <div className={styles.scoreNumberRow}>
                      <span className={styles.scoreNumeral}>{report.score}</span>
                      <span className={styles.scoreOutOf}>/ 100</span>
                    </div>
                    <p className={styles.scoreLabel}>
                      Live posture across {report.ordersCount} orders &amp; {report.customersCount} clients
                    </p>
                  </div>
                  <span className={`${styles.posturePill} ${postureClass}`}>
                    {report.posture}
                  </span>
                </div>

                <div className={styles.pillarList}>
                  {report.pillars.map((pillar) => {
                    const pct = Math.round((pillar.score / pillar.maxScore) * 100);
                    const barTone =
                      pillar.status === 'healthy'
                        ? styles.barHealthy
                        : pillar.status === 'watch'
                          ? styles.barWatch
                          : styles.barLagging;
                    return (
                      <div key={pillar.key} className={styles.pillarRow}>
                        <div className={styles.pillarMeta}>
                          <span className={styles.pillarName}>{pillar.label}</span>
                          <span className={styles.pillarScore}>
                            {pillar.score}/{pillar.maxScore}
                          </span>
                        </div>
                        <div className={styles.barTrack}>
                          <div className={`${styles.barFill} ${barTone}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className={styles.dragCard} data-testid="shop-health-top-drag">
                <div>
                  <span className={styles.dragEyebrow}>
                    <Symbol name="warning" size={14} />
                    <span>Biggest Drag Right Now</span>
                  </span>
                  <h2 className={styles.dragHeadline}>{report.topDrag.headline}</h2>
                  <p className={styles.dragDetail}>{report.topDrag.detail}</p>
                </div>

                <div className={styles.dragFooter}>
                  <span className={styles.dragPillarTag}>
                    {report.topDrag.label} · {report.topDrag.score}/25
                  </span>
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    onClick={handleDragAction}
                  >
                    <span>{report.topDrag.ctaLabel}</span>
                    <Symbol name="chevron_right" size={16} />
                  </button>
                </div>
              </section>
            </div>

            {/* ── 4 Silent Leak Diagnostics ── */}
            <div className={styles.diagnosticsGrid}>
              {/* 1. Ghost Clients */}
              <section id="ghost-clients" className={styles.card}>
                <div className={styles.diagHeader}>
                  <div className={styles.diagTitleWrap}>
                    <div className={styles.diagIcon}>
                      <Symbol name="group" size={18} />
                    </div>
                    <div>
                      <h3 className={styles.diagTitle}>Ghost Clients (60+ Days Quiet)</h3>
                      <p className={styles.diagSub}>
                        Past clients with measurements on file who haven&apos;t re-ordered
                      </p>
                    </div>
                  </div>
                </div>

                <div className={styles.metricHighlightRow}>
                  <div className={styles.miniStat}>
                    <span className={styles.miniStatLabel}>Est. Repeat Value</span>
                    <span
                      className={`${styles.miniStatVal} ${
                        report.ghostClients.totalAtRiskRevenue > 0 ? styles.miniStatValWarn : styles.miniStatValGood
                      }`}
                    >
                      {formatCurrency(report.ghostClients.totalAtRiskRevenue, currency)}
                    </span>
                  </div>
                  <div className={styles.miniStat}>
                    <span className={styles.miniStatLabel}>Repeat Rate</span>
                    <span className={styles.miniStatVal}>
                      {report.ghostClients.retentionRatePercent}%
                    </span>
                  </div>
                </div>

                {report.ghostClients.candidates.length > 0 ? (
                  <div className={styles.ghostList}>
                    {report.ghostClients.candidates.slice(0, 5).map((client) => (
                      <div key={client.id} className={styles.ghostRow}>
                        <div className={styles.ghostInfo}>
                          <button
                            type="button"
                            className={styles.ghostNameBtn}
                            onClick={() =>
                              router.push(
                                ROUTES.customerDetail({ id: client.id, fullName: client.fullName })
                              )
                            }
                          >
                            {client.fullName}
                          </button>
                          <span className={styles.ghostMeta}>
                            {client.daysSinceLastOrder}d quiet · Est.{' '}
                            {formatCurrency(client.estimatedRepeatValue, currency)}
                          </span>
                        </div>
                        {client.whatsappNumber ? (
                          <a
                            href={buildGhostWhatsAppUrl(client.fullName, client.whatsappNumber)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.waBtn}
                          >
                            <Symbol name="chat" size={14} />
                            <span>Check In</span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            className={styles.secondaryBtn}
                            onClick={() =>
                              router.push(
                                ROUTES.customerDetail({ id: client.id, fullName: client.fullName })
                              )
                            }
                          >
                            View
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className={styles.emptyInline}>
                    No past clients have gone silent for 60+ days. Keep sending timely WhatsApp updates after handover to maintain repeat orders.
                  </div>
                )}

                <button
                  type="button"
                  className={styles.cardFooterLink}
                  onClick={() => router.push(ROUTES.customers)}
                >
                  <span>Open Client Directory</span>
                  <Symbol name="chevron_right" size={16} />
                </button>
              </section>

              {/* 2. Deposit & Cash-Flow Discipline */}
              <section className={styles.card}>
                <div className={styles.diagHeader}>
                  <div className={styles.diagTitleWrap}>
                    <div className={styles.diagIcon}>
                      <Symbol name="payments" size={18} />
                    </div>
                    <div>
                      <h3 className={styles.diagTitle}>Deposit &amp; Cash-Flow Discipline</h3>
                      <p className={styles.diagSub}>
                        Upfront funding vs. {report.depositDiscipline.benchmarkPercent}% healthy target
                      </p>
                    </div>
                  </div>
                </div>

                <div className={styles.metricHighlightRow}>
                  <div className={styles.miniStat}>
                    <span className={styles.miniStatLabel}>Avg Upfront Deposit</span>
                    <span
                      className={`${styles.miniStatVal} ${
                        report.depositDiscipline.avgDepositPercent >= report.depositDiscipline.benchmarkPercent
                          ? styles.miniStatValGood
                          : styles.miniStatValWarn
                      }`}
                    >
                      {report.depositDiscipline.avgDepositPercent}%
                    </span>
                  </div>
                  <div className={styles.miniStat}>
                    <span className={styles.miniStatLabel}>Delivered Unpaid</span>
                    <span
                      className={`${styles.miniStatVal} ${
                        report.depositDiscipline.deliveredUnpaidAmount > 0
                          ? styles.miniStatValDanger
                          : styles.miniStatValGood
                      }`}
                    >
                      {formatCurrency(report.depositDiscipline.deliveredUnpaidAmount, currency)}
                    </span>
                  </div>
                </div>

                <div className={styles.pillarRow}>
                  <div className={styles.pillarMeta}>
                    <span className={styles.pillarName}>Upfront Deposit Pace</span>
                    <span className={styles.pillarScore}>
                      {report.depositDiscipline.avgDepositPercent}% / {report.depositDiscipline.benchmarkPercent}% target
                    </span>
                  </div>
                  <div className={styles.barTrack}>
                    <div
                      className={`${styles.barFill} ${
                        report.depositDiscipline.avgDepositPercent >= report.depositDiscipline.benchmarkPercent
                          ? styles.barHealthy
                          : styles.barWatch
                      }`}
                      style={{ width: `${Math.min(100, report.depositDiscipline.avgDepositPercent)}%` }}
                    />
                  </div>
                </div>

                <div className={styles.emptyInline}>
                  {report.depositDiscipline.deliveredUnpaidCount > 0
                    ? `${report.depositDiscipline.deliveredUnpaidCount} delivered ${report.depositDiscipline.deliveredUnpaidCount === 1 ? 'order still has' : 'orders still have'} an unpaid balance. Collect remaining balances before taking new credit jobs.`
                    : 'Zero unpaid delivered garments. Collecting 60%+ upfront keeps fabric and labor cash-positive.'}
                </div>

                <button
                  type="button"
                  className={styles.cardFooterLink}
                  onClick={() => router.push(ROUTES.collections)}
                >
                  <span>Open Collections</span>
                  <Symbol name="chevron_right" size={16} />
                </button>
              </section>

              {/* 3. First-Fit Accuracy & Rework */}
              <section className={styles.card}>
                <div className={styles.diagHeader}>
                  <div className={styles.diagTitleWrap}>
                    <div className={styles.diagIcon}>
                      <Symbol name="content_cut" size={18} />
                    </div>
                    <div>
                      <h3 className={styles.diagTitle}>First-Fit Accuracy &amp; Rework</h3>
                      <p className={styles.diagSub}>
                        Garments passing first fitting without costly alteration loops
                      </p>
                    </div>
                  </div>
                </div>

                <div className={styles.metricHighlightRow}>
                  <div className={styles.miniStat}>
                    <span className={styles.miniStatLabel}>First-Fit Pass Rate</span>
                    <span
                      className={`${styles.miniStatVal} ${
                        report.fitAccuracy.firstFitPercent >= 80
                          ? styles.miniStatValGood
                          : report.fitAccuracy.firstFitPercent >= 65
                            ? styles.miniStatValWarn
                            : styles.miniStatValDanger
                      }`}
                    >
                      {report.fitAccuracy.firstFitPercent}%
                    </span>
                  </div>
                  <div className={styles.miniStat}>
                    <span className={styles.miniStatLabel}>Rework Garments</span>
                    <span
                      className={`${styles.miniStatVal} ${
                        report.fitAccuracy.reworkCount > 0 ? styles.miniStatValWarn : styles.miniStatValGood
                      }`}
                    >
                      {report.fitAccuracy.reworkCount} / {report.fitAccuracy.evaluatedCount}
                    </span>
                  </div>
                </div>

                <div className={styles.emptyInline}>
                  {report.fitAccuracy.evaluatedCount === 0
                    ? 'As orders reach Ready and Delivered, MyStitchBook tracks rework loops automatically from your fitting verdicts and stage history.'
                    : report.fitAccuracy.reworkCount > 0
                      ? `${report.fitAccuracy.reworkCount} completed ${report.fitAccuracy.reworkCount === 1 ? 'garment returned' : 'garments returned'} for pin adjustments. Tightening intake measurements saves hours of unpaid bench rework.`
                      : 'Every evaluated garment passed cleanly without a rework loop.'}
                </div>

                <button
                  type="button"
                  className={styles.cardFooterLink}
                  onClick={() => router.push(ROUTES.calendarWithFilter('fitting'))}
                >
                  <span>Review Fittings Schedule</span>
                  <Symbol name="chevron_right" size={16} />
                </button>
              </section>

              {/* 4. Floor Bottleneck & Stage Velocity */}
              <section className={styles.card}>
                <div className={styles.diagHeader}>
                  <div className={styles.diagTitleWrap}>
                    <div className={styles.diagIcon}>
                      <Symbol name="schedule" size={18} />
                    </div>
                    <div>
                      <h3 className={styles.diagTitle}>Floor Bottleneck &amp; Stage Velocity</h3>
                      <p className={styles.diagSub}>
                        Average days orders spend in each workshop stage
                      </p>
                    </div>
                  </div>
                </div>

                <div className={styles.stageList}>
                  {report.stageVelocity.stages.map((st) => {
                    const widthPct = Math.min(100, Math.round((st.avgDays / maxStageDays) * 100));
                    return (
                      <div key={st.stage} className={styles.stageRow}>
                        <div className={styles.stageTop}>
                          <span className={styles.stageNameWrap}>
                            <span>{st.label}</span>
                            {st.isBottleneck && (
                              <span className={styles.bottleneckTag}>Bottleneck</span>
                            )}
                          </span>
                          <span className={styles.stageDays}>
                            {st.avgDays}d avg · {st.activeCount} active
                          </span>
                        </div>
                        <div className={styles.barTrack}>
                          <div
                            className={`${styles.barFill} ${
                              st.isBottleneck ? styles.barWatch : styles.barHealthy
                            }`}
                            style={{ width: `${Math.max(st.avgDays > 0 ? 8 : 0, widthPct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className={styles.metricHighlightRow}>
                  <div className={styles.miniStat}>
                    <span className={styles.miniStatLabel}>On-Time Rate</span>
                    <span className={styles.miniStatVal}>
                      {report.stageVelocity.onTimeRatePercent}%
                    </span>
                  </div>
                  <div className={styles.miniStat}>
                    <span className={styles.miniStatLabel}>Overdue Active</span>
                    <span
                      className={`${styles.miniStatVal} ${
                        report.stageVelocity.overdueCount > 0
                          ? styles.miniStatValDanger
                          : styles.miniStatValGood
                      }`}
                    >
                      {report.stageVelocity.overdueCount}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  className={styles.cardFooterLink}
                  onClick={() => router.push(ROUTES.production)}
                >
                  <span>Open Production Board</span>
                  <Symbol name="chevron_right" size={16} />
                </button>
              </section>
            </div>
          </>
        )}
      </div>
    </PageLayout>
  );
}

