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
  type HealthPillarKey,
} from '@/lib/shopHealth';
import { formatCurrency, getShopCurrency, getWhatsAppLink } from '@/lib/formatters';
import { ROUTES } from '@/lib/routes';
import { getStaffDisplayRole } from '@/lib/types';
import styles from './page.module.css';

interface DailyPrescription {
  id: string;
  tag: string;
  title: string;
  detail: string;
  ctaLabel: string;
  href: string;
  tone: 'urgent' | 'watch' | 'healthy';
}

const VITAL_META: Record<
  HealthPillarKey,
  { shortTitle: string; icon: string; ringColor: string }
> = {
  ghostClients: {
    shortTitle: 'Client Pulse',
    icon: 'group',
    ringColor: '#10b981',
  },
  depositDiscipline: {
    shortTitle: 'Cash Vitality',
    icon: 'payments',
    ringColor: '#6366f1',
  },
  fitAccuracy: {
    shortTitle: 'Fit Precision',
    icon: 'content_cut',
    ringColor: '#8b5cf6',
  },
  stageVelocity: {
    shortTitle: 'Floor Tempo',
    icon: 'schedule',
    ringColor: '#f59e0b',
  },
};

export default function ShopHealthPage() {
  const router = useRouter();
  const { user, isOwner } = useAuth();
  const { currentShop, orders, customers, isLoaded } = useData();
  const isDesktop = useIsDesktop();
  const currency = getShopCurrency(currentShop);

  const report = useMemo(() => computeShopHealth(orders, customers), [orders, customers]);

  const prescriptions = useMemo<DailyPrescription[]>(() => {
    if (!report.unlocked) return [];
    const list: DailyPrescription[] = [];

    if (report.depositDiscipline.deliveredUnpaidAmount > 0) {
      list.push({
        id: 'collect-debt',
        tag: 'Cash Flow',
        title: `Collect ${formatCurrency(report.depositDiscipline.deliveredUnpaidAmount, currency)} in unpaid balances`,
        detail: `${report.depositDiscipline.deliveredUnpaidCount} delivered ${report.depositDiscipline.deliveredUnpaidCount === 1 ? 'order still owes' : 'orders still owe'} you money. Follow up before starting new credit work.`,
        ctaLabel: 'Collect Now',
        href: ROUTES.collections,
        tone: 'urgent',
      });
    }

    if (report.stageVelocity.overdueCount > 0) {
      list.push({
        id: 'clear-overdue',
        tag: 'Floor Tempo',
        title: `Clear ${report.stageVelocity.overdueCount} overdue ${report.stageVelocity.overdueCount === 1 ? 'outfit' : 'outfits'} today`,
        detail: report.stageVelocity.bottleneckStage
          ? `Work is piling up in ${report.stageVelocity.bottleneckStage.label} (${report.stageVelocity.bottleneckStage.avgDays}d avg). Unblock this table first.`
          : 'Prioritize overdue garments before taking new rush bookings.',
        ctaLabel: 'View Overdue',
        href: `${ROUTES.production}?op=overdue`,
        tone: 'urgent',
      });
    }

    if (report.ghostClients.candidates.length > 0) {
      list.push({
        id: 'winback-ghosts',
        tag: 'Client Pulse',
        title: `Reconnect with ${report.ghostClients.candidates.length} quiet returning ${report.ghostClients.candidates.length === 1 ? 'client' : 'clients'}`,
        detail: `Up to ${formatCurrency(report.ghostClients.totalAtRiskRevenue, currency)} in repeat orders sitting idle for 60+ days. One WhatsApp check-in revives repeat bookings.`,
        ctaLabel: 'Message Clients',
        href: '#ghost-clients',
        tone: 'watch',
      });
    }

    if (report.depositDiscipline.avgDepositPercent < report.depositDiscipline.benchmarkPercent) {
      list.push({
        id: 'raise-deposit',
        tag: 'Cash Vitality',
        title: `Raise upfront deposits from ${report.depositDiscipline.avgDepositPercent}% toward ${report.depositDiscipline.benchmarkPercent}%`,
        detail: 'Collecting at least 60% upfront covers cloth, lining, and workshop labor before you cut.',
        ctaLabel: 'New Order',
        href: ROUTES.orderNew,
        tone: 'watch',
      });
    }

    if (report.fitAccuracy.reworkCount > 0) {
      list.push({
        id: 'tighten-fittings',
        tag: 'Fit Precision',
        title: `Cut rework loops (${report.fitAccuracy.reworkCount} recent ${report.fitAccuracy.reworkCount === 1 ? 'alteration' : 'alterations'})`,
        detail: 'Verify key measurement points at intake and confirm fitting dates early to protect bench hours.',
        ctaLabel: 'Fittings',
        href: ROUTES.calendarWithFilter('fitting'),
        tone: 'watch',
      });
    }

    if (list.length === 0) {
      list.push({
        id: 'keep-momentum',
        tag: 'Peak Vitality',
        title: 'All workshop vitals are strong today',
        detail: 'Keep collecting 60%+ deposits upfront and logging fittings on time to protect your score.',
        ctaLabel: 'Open Production',
        href: ROUTES.production,
        tone: 'healthy',
      });
    }

    return list.slice(0, 3);
  }, [report, currency]);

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

  const postureTone =
    report.posture === 'Strong'
      ? 'strong'
      : report.posture === 'Steady'
        ? 'steady'
        : report.posture === 'Needs Attention'
          ? 'attention'
          : 'risk';

  const postureClass =
    postureTone === 'strong'
      ? styles.postureStrong
      : postureTone === 'steady'
        ? styles.postureSteady
        : postureTone === 'attention'
          ? styles.postureAttention
          : styles.postureRisk;

  const auraClass =
    postureTone === 'strong'
      ? styles.auraStrong
      : postureTone === 'steady'
        ? styles.auraSteady
        : postureTone === 'attention'
          ? styles.auraAttention
          : styles.auraRisk;

  const ringStrokeColor =
    postureTone === 'strong'
      ? '#10b981'
      : postureTone === 'steady'
        ? '#6366f1'
        : postureTone === 'attention'
          ? '#f59e0b'
          : '#ef4444';

  const mainRadius = 64;
  const mainCircumference = 2 * Math.PI * mainRadius;
  const mainDashOffset = mainCircumference * (1 - Math.max(0, Math.min(100, report.score)) / 100);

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

  const handleHref = (href: string) => {
    if (href === '#ghost-clients') {
      const el = document.getElementById('ghost-clients');
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    router.push(href);
  };

  return (
    <PageLayout
      width={isDesktop ? 'full' : 'narrow'}
      header={
        !isDesktop ? (
          <TopBar
            title="Shop Health"
            subtitle="Live vitals & daily prescriptions"
          />
        ) : undefined
      }
    >
      <div className={styles.pageStack}>
        {isDesktop && (
          <header className={styles.desktopHeader}>
            <div>
              <div className={styles.desktopTitleRow}>
                <h1 className={styles.desktopTitle}>Workshop Vitals</h1>
                {report.unlocked && (
                  <span className={`${styles.posturePill} ${postureClass}`}>
                    <span className={styles.livePulseDot} />
                    <span>{report.posture} · {report.score}/100</span>
                  </span>
                )}
              </div>
              <p className={styles.desktopSubtitle}>
                Live business health diagnosis, daily prescriptions, and silent leak monitoring.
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
          <div className={styles.glassCard}>
            <Skeleton height={160} />
            <Skeleton height={110} />
          </div>
        ) : !report.unlocked ? (
          <section className={styles.unlockCard} data-testid="shop-health-locked">
            <div className={styles.unlockOrb}>
              <Symbol name="info" size={24} />
            </div>
            <h2 className={styles.unlockTitle}>Workshop Vitals Unlock Automatically</h2>
            <p className={styles.unlockDesc}>
              Log at least {SHOP_HEALTH_MIN_ORDERS} orders across {SHOP_HEALTH_MIN_CUSTOMERS} customers so MyStitchBook can measure your client pulse, cash vitality, fit precision, and floor tempo.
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
            {/* ── 1. Vitality Ring Hero + Priority Prescription ── */}
            <div className={styles.heroGrid}>
              <section
                className={`${styles.vitalHeroCard} ${auraClass}`}
                data-testid="shop-health-score-card"
              >
                {/* Animated ECG Pulse Line Backdrop */}
                <svg
                  className={styles.ecgWave}
                  viewBox="0 0 420 64"
                  fill="none"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    className={styles.ecgPath}
                    d="M0 36 L85 36 L102 36 L112 22 L124 48 L138 10 L152 54 L164 36 L255 36 L270 36 L280 24 L292 46 L305 14 L318 50 L330 36 L420 36"
                    stroke={ringStrokeColor}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>

                <div className={styles.vitalHeroTop}>
                  <div className={styles.liveTag}>
                    <span className={styles.livePulseDot} />
                    <span>Live Shop Vitals</span>
                  </div>
                  <span className={`${styles.posturePill} ${postureClass}`}>
                    {report.posture}
                  </span>
                </div>

                {/* Animated Circular Vitality Ring */}
                <div className={styles.ringCenterWrap}>
                  <div className={styles.ringBox}>
                    <svg className={styles.ringSvg} viewBox="0 0 156 156" aria-hidden="true">
                      <circle
                        cx="78"
                        cy="78"
                        r={mainRadius}
                        className={styles.ringTrack}
                        strokeWidth="12"
                        fill="none"
                      />
                      <circle
                        cx="78"
                        cy="78"
                        r={mainRadius}
                        className={styles.ringProgress}
                        stroke={ringStrokeColor}
                        strokeWidth="12"
                        strokeLinecap="round"
                        fill="none"
                        strokeDasharray={mainCircumference}
                        strokeDashoffset={mainDashOffset}
                      />
                    </svg>
                    <div className={styles.ringCenterText}>
                      <span className={styles.scoreNumeral}>{report.score}</span>
                      <span className={styles.scoreOutOf}>Vitality Score</span>
                    </div>
                  </div>
                  <p className={styles.scoreLabel}>
                    Diagnosed across {report.ordersCount} orders &amp; {report.customersCount} clients
                  </p>
                </div>

                {/* 4 Apple-Fitness-Style Mini Vital Rings */}
                <div className={styles.miniRingsGrid}>
                  {report.pillars.map((pillar) => {
                    const meta = VITAL_META[pillar.key];
                    const pct = Math.round((pillar.score / pillar.maxScore) * 100);
                    const r = 18;
                    const circ = 2 * Math.PI * r;
                    const offset = circ * (1 - pct / 100);
                    return (
                      <div key={pillar.key} className={styles.miniRingItem}>
                        <div className={styles.miniRingSvgWrap}>
                          <svg className={styles.miniRingSvg} viewBox="0 0 44 44" aria-hidden="true">
                            <circle
                              cx="22"
                              cy="22"
                              r={r}
                              className={styles.miniRingTrack}
                              strokeWidth="4.5"
                              fill="none"
                            />
                            <circle
                              cx="22"
                              cy="22"
                              r={r}
                              className={styles.miniRingProgress}
                              stroke={meta.ringColor}
                              strokeWidth="4.5"
                              strokeLinecap="round"
                              fill="none"
                              strokeDasharray={circ}
                              strokeDashoffset={offset}
                            />
                          </svg>
                          <span className={styles.miniRingScore}>{pillar.score}</span>
                        </div>
                        <span className={styles.miniRingName}>{meta.shortTitle}</span>
                        <span className={styles.miniRingSub}>{pillar.score}/{pillar.maxScore}</span>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Right Column: Priority Drag + Today's Action Plan */}
              <div className={styles.heroSideStack}>
                <section className={styles.dragCard} data-testid="shop-health-top-drag">
                  <div>
                    <span className={styles.dragEyebrow}>
                      <Symbol name="warning" size={14} />
                      <span>Primary Diagnosis</span>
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
                      onClick={() => handleHref(report.topDrag.ctaHref)}
                    >
                      <span>{report.topDrag.ctaLabel}</span>
                      <Symbol name="chevron_right" size={16} />
                    </button>
                  </div>
                </section>

                {/* Today's Prescriptions (Day-to-Day Action Plan) */}
                <section className={styles.glassCard} data-testid="shop-health-prescriptions">
                  <div className={styles.sectionHeaderRow}>
                    <div>
                      <h3 className={styles.sectionTitle}>Today&apos;s Prescriptions</h3>
                      <p className={styles.sectionSub}>
                        Concrete steps to strengthen your workshop today
                      </p>
                    </div>
                    <span className={styles.stepCountBadge}>{prescriptions.length} steps</span>
                  </div>

                  <div className={styles.prescriptionList}>
                    {prescriptions.map((item, idx) => (
                      <div key={item.id} className={styles.prescriptionRow}>
                        <span
                          className={`${styles.rxStepNum} ${
                            item.tone === 'urgent'
                              ? styles.rxUrgent
                              : item.tone === 'watch'
                                ? styles.rxWatch
                                : styles.rxHealthy
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className={styles.rxBody}>
                          <span className={styles.rxTag}>{item.tag}</span>
                          <p className={styles.rxTitle}>{item.title}</p>
                          <p className={styles.rxDetail}>{item.detail}</p>
                        </div>
                        <button
                          type="button"
                          className={styles.rxBtn}
                          onClick={() => handleHref(item.href)}
                        >
                          <span>{item.ctaLabel}</span>
                          <Symbol name="chevron_right" size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </div>

            {/* ── 2. 4 Glassmorphic Vital Diagnostic Cards ── */}
            <div className={styles.diagnosticsGrid}>
              {/* 1. Client Pulse (Ghost Clients) */}
              <section id="ghost-clients" className={styles.glassCard}>
                <div className={styles.diagHeader}>
                  <div className={styles.diagTitleWrap}>
                    <div className={`${styles.diagIcon} ${styles.iconEmerald}`}>
                      <Symbol name="group" size={18} />
                    </div>
                    <div>
                      <h3 className={styles.diagTitle}>Client Pulse · Quiet Clients</h3>
                      <p className={styles.diagSub}>
                        Past clients with saved measurements quiet for 60+ days
                      </p>
                    </div>
                  </div>
                </div>

                <div className={styles.metricHighlightRow}>
                  <div className={styles.miniStat}>
                    <span className={styles.miniStatLabel}>Est. Repeat Value</span>
                    <span
                      className={`${styles.miniStatVal} ${
                        report.ghostClients.totalAtRiskRevenue > 0
                          ? styles.miniStatValWarn
                          : styles.miniStatValGood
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

              {/* 2. Cash Vitality (Deposit Discipline) */}
              <section className={styles.glassCard}>
                <div className={styles.diagHeader}>
                  <div className={styles.diagTitleWrap}>
                    <div className={`${styles.diagIcon} ${styles.iconIndigo}`}>
                      <Symbol name="payments" size={18} />
                    </div>
                    <div>
                      <h3 className={styles.diagTitle}>Cash Vitality · Deposits</h3>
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
                        report.depositDiscipline.avgDepositPercent >=
                        report.depositDiscipline.benchmarkPercent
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
                        report.depositDiscipline.avgDepositPercent >=
                        report.depositDiscipline.benchmarkPercent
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

              {/* 3. Fit Precision (First-Fit Accuracy & Rework) */}
              <section className={styles.glassCard}>
                <div className={styles.diagHeader}>
                  <div className={styles.diagTitleWrap}>
                    <div className={`${styles.diagIcon} ${styles.iconViolet}`}>
                      <Symbol name="content_cut" size={18} />
                    </div>
                    <div>
                      <h3 className={styles.diagTitle}>Fit Precision · Rework</h3>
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
                        report.fitAccuracy.reworkCount > 0
                          ? styles.miniStatValWarn
                          : styles.miniStatValGood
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

              {/* 4. Floor Tempo (Bottleneck & Stage Velocity) */}
              <section className={styles.glassCard}>
                <div className={styles.diagHeader}>
                  <div className={styles.diagTitleWrap}>
                    <div className={`${styles.diagIcon} ${styles.iconAmber}`}>
                      <Symbol name="schedule" size={18} />
                    </div>
                    <div>
                      <h3 className={styles.diagTitle}>Floor Tempo · Velocity</h3>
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
