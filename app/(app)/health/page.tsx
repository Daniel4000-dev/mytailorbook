'use client';

import { useMemo, useState } from 'react';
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

interface TodayStep {
  id: string;
  title: string;
  ctaLabel: string;
  href: string;
  tone: 'urgent' | 'watch' | 'healthy';
}

const RING_META: Record<HealthPillarKey, { label: string; color: string }> = {
  ghostClients: { label: 'Customers', color: '#10b981' },
  depositDiscipline: { label: 'Deposits', color: '#6366f1' },
  fitAccuracy: { label: 'Fittings', color: '#8b5cf6' },
  stageVelocity: { label: 'Speed', color: '#f59e0b' },
};

export default function ShopHealthPage() {
  const router = useRouter();
  const { user, isOwner } = useAuth();
  const { currentShop, orders, customers, isLoaded } = useData();
  const isDesktop = useIsDesktop();
  const currency = getShopCurrency(currentShop);

  const report = useMemo(() => computeShopHealth(orders, customers), [orders, customers]);

  const [expandedKey, setExpandedKey] = useState<HealthPillarKey | null>(
    report.ghostClients.candidates.length > 0 ? 'ghostClients' : null
  );

  const todaySteps = useMemo<TodayStep[]>(() => {
    if (!report.unlocked) return [];
    const steps: TodayStep[] = [];

    if (report.depositDiscipline.deliveredUnpaidAmount > 0) {
      steps.push({
        id: 'collect',
        title: `Collect ${formatCurrency(report.depositDiscipline.deliveredUnpaidAmount, currency)} owed on ${report.depositDiscipline.deliveredUnpaidCount} delivered ${report.depositDiscipline.deliveredUnpaidCount === 1 ? 'order' : 'orders'}`,
        ctaLabel: 'Open Collections',
        href: ROUTES.collections,
        tone: 'urgent',
      });
    }

    if (report.stageVelocity.overdueCount > 0) {
      steps.push({
        id: 'overdue',
        title: `Finish ${report.stageVelocity.overdueCount} overdue ${report.stageVelocity.overdueCount === 1 ? 'outfit' : 'outfits'} before taking new rush work`,
        ctaLabel: 'View Overdue',
        href: `${ROUTES.production}?op=overdue`,
        tone: 'urgent',
      });
    }

    if (report.ghostClients.candidates.length > 0) {
      steps.push({
        id: 'quiet-clients',
        title: `Message ${report.ghostClients.candidates.length} past ${report.ghostClients.candidates.length === 1 ? 'client' : 'clients'} who haven't ordered in 60+ days`,
        ctaLabel: 'See Clients',
        href: '#ghost-clients',
        tone: 'watch',
      });
    }

    if (
      steps.length < 3 &&
      report.depositDiscipline.avgDepositPercent < report.depositDiscipline.benchmarkPercent
    ) {
      steps.push({
        id: 'deposit',
        title: `Ask for ${report.depositDiscipline.benchmarkPercent}%+ deposit upfront (currently ${report.depositDiscipline.avgDepositPercent}%)`,
        ctaLabel: 'New Order',
        href: ROUTES.orderNew,
        tone: 'watch',
      });
    }

    if (steps.length < 3 && report.fitAccuracy.reworkCount > 0) {
      steps.push({
        id: 'fittings',
        title: `Double-check measurements at intake to avoid alterations (${report.fitAccuracy.reworkCount} recent)`,
        ctaLabel: 'Fittings',
        href: ROUTES.calendarWithFilter('fitting'),
        tone: 'watch',
      });
    }

    if (steps.length === 0) {
      steps.push({
        id: 'all-good',
        title: 'Everything in your shop looks healthy today. Keep collecting 60%+ deposits upfront.',
        ctaLabel: 'Open Production',
        href: ROUTES.production,
        tone: 'healthy',
      });
    }

    return steps.slice(0, 3);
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

  const postureLabel =
    postureTone === 'strong'
      ? 'Healthy'
      : postureTone === 'steady'
        ? 'Doing Well'
        : postureTone === 'attention'
          ? 'Needs Attention'
          : 'At Risk';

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

  const mainRadius = 60;
  const mainCircumference = 2 * Math.PI * mainRadius;
  const mainDashOffset =
    mainCircumference * (1 - Math.max(0, Math.min(100, report.score)) / 100);

  const maxStageDays = Math.max(1, ...report.stageVelocity.stages.map((s) => s.avgDays));

  const buildGhostWhatsAppUrl = (clientName: string, phone: string) => {
    const shopName = currentShop?.name || 'our shop';
    const rawTemplate =
      currentShop?.outreachTemplate ||
      `Hello {name}, it has been a while since your last outfit with {shop}. We still have your measurements on file whenever you are ready for your next outfit.`;
    const message = rawTemplate
      .replace(/\{name\}/g, clientName.split(' ')[0] || clientName)
      .replace(/\{shop\}/g, shopName);
    return getWhatsAppLink(phone, message);
  };

  const handleHref = (href: string) => {
    if (href === '#ghost-clients') {
      setExpandedKey('ghostClients');
      const el = document.getElementById('ghost-clients');
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    router.push(href);
  };

  const toggleSection = (key: HealthPillarKey) => {
    setExpandedKey((prev) => (prev === key ? null : key));
  };

  return (
    <PageLayout
      width={isDesktop ? 'full' : 'narrow'}
      header={
        !isDesktop ? (
          <TopBar
            title="Shop Health"
            subtitle="How your shop is doing today"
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
                    <span className={styles.livePulseDot} />
                    <span>{postureLabel} · {report.score}/100</span>
                  </span>
                )}
              </div>
              <p className={styles.desktopSubtitle}>
                A quick checkup on your customers, deposits, fittings, and order speed.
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
              </div>
            )}
          </header>
        )}

        {!isLoaded ? (
          <div className={styles.glassCard}>
            <Skeleton height={180} />
            <Skeleton height={100} />
          </div>
        ) : !report.unlocked ? (
          <section className={styles.unlockCard} data-testid="shop-health-locked">
            <div className={styles.unlockOrb}>
              <Symbol name="info" size={24} />
            </div>
            <h2 className={styles.unlockTitle}>Shop Health Unlocks Soon</h2>
            <p className={styles.unlockDesc}>
              Save at least {SHOP_HEALTH_MIN_ORDERS} orders across {SHOP_HEALTH_MIN_CUSTOMERS} customers and MyStitchBook will check your deposits, quiet customers, fittings, and order speed automatically.
            </p>
            <div className={styles.unlockBars}>
              <div className={styles.pillarRow}>
                <div className={styles.pillarMeta}>
                  <span className={styles.pillarName}>Orders Saved</span>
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
            {/* ── 1. Calm Glass Hero Ring + 4 Plain-English Mini Rings ── */}
            <div className={styles.heroGrid}>
              <section
                className={`${styles.vitalHeroCard} ${auraClass}`}
                data-testid="shop-health-score-card"
              >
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
                    <span>Shop Checkup</span>
                  </div>
                  <span className={`${styles.posturePill} ${postureClass}`}>
                    {postureLabel}
                  </span>
                </div>

                <div className={styles.ringCenterWrap}>
                  <div className={styles.ringBox}>
                    <svg className={styles.ringSvg} viewBox="0 0 148 148" aria-hidden="true">
                      <circle
                        cx="74"
                        cy="74"
                        r={mainRadius}
                        className={styles.ringTrack}
                        strokeWidth="11"
                        fill="none"
                      />
                      <circle
                        cx="74"
                        cy="74"
                        r={mainRadius}
                        className={styles.ringProgress}
                        stroke={ringStrokeColor}
                        strokeWidth="11"
                        strokeLinecap="round"
                        fill="none"
                        strokeDasharray={mainCircumference}
                        strokeDashoffset={mainDashOffset}
                      />
                    </svg>
                    <div className={styles.ringCenterText}>
                      <span className={styles.scoreNumeral}>{report.score}</span>
                      <span className={styles.scoreOutOf}>out of 100</span>
                    </div>
                  </div>
                  <p className={styles.scoreLabel}>
                    Based on {report.ordersCount} orders &amp; {report.customersCount} customers
                  </p>
                </div>

                <div className={styles.miniRingsGrid}>
                  {report.pillars.map((pillar) => {
                    const meta = RING_META[pillar.key];
                    const pct = Math.round((pillar.score / pillar.maxScore) * 100);
                    const r = 17;
                    const circ = 2 * Math.PI * r;
                    const offset = circ * (1 - pct / 100);
                    const isSelected = expandedKey === pillar.key;
                    return (
                      <button
                        key={pillar.key}
                        type="button"
                        className={`${styles.miniRingItem} ${isSelected ? styles.miniRingItemActive : ''}`}
                        onClick={() => toggleSection(pillar.key)}
                      >
                        <div className={styles.miniRingSvgWrap}>
                          <svg className={styles.miniRingSvg} viewBox="0 0 42 42" aria-hidden="true">
                            <circle
                              cx="21"
                              cy="21"
                              r={r}
                              className={styles.miniRingTrack}
                              strokeWidth="4"
                              fill="none"
                            />
                            <circle
                              cx="21"
                              cy="21"
                              r={r}
                              className={styles.miniRingProgress}
                              stroke={meta.color}
                              strokeWidth="4"
                              strokeLinecap="round"
                              fill="none"
                              strokeDasharray={circ}
                              strokeDashoffset={offset}
                            />
                          </svg>
                          <span className={styles.miniRingScore}>{pillar.score}</span>
                        </div>
                        <span className={styles.miniRingName}>{meta.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* ── 2. Single "Do This Today" Card (No Duplicate Diagnosis) ── */}
              <section className={styles.glassCard} data-testid="shop-health-top-drag">
                <div className={styles.sectionHeaderRow}>
                  <div>
                    <h2 className={styles.sectionTitle}>Do This Today</h2>
                    <p className={styles.sectionSub}>
                      Simple steps that will improve your shop right away
                    </p>
                  </div>
                </div>

                <div className={styles.stepList}>
                  {todaySteps.map((step, idx) => (
                    <div key={step.id} className={styles.stepRow}>
                      <span
                        className={`${styles.stepDot} ${
                          step.tone === 'urgent'
                            ? styles.stepUrgent
                            : step.tone === 'watch'
                              ? styles.stepWatch
                              : styles.stepHealthy
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <p className={styles.stepText}>{step.title}</p>
                      <button
                        type="button"
                        className={styles.stepBtn}
                        onClick={() => handleHref(step.href)}
                      >
                        <span>{step.ctaLabel}</span>
                        <Symbol name="chevron_right" size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* ── 3. 4 Compact Tap-to-Expand Glass Checkup Rows ── */}
            <div className={styles.accordionStack}>
              {/* 1. Quiet Customers */}
              <section id="ghost-clients" className={styles.accordionCard}>
                <button
                  type="button"
                  className={styles.accordionTrigger}
                  onClick={() => toggleSection('ghostClients')}
                  aria-expanded={expandedKey === 'ghostClients'}
                >
                  <div className={styles.accordionLeft}>
                    <span className={`${styles.diagIcon} ${styles.iconEmerald}`}>
                      <Symbol name="group" size={18} />
                    </span>
                    <div className={styles.accordionText}>
                      <span className={styles.accordionTitle}>Quiet Customers</span>
                      <span className={styles.accordionSummary}>
                        {report.ghostClients.candidates.length > 0
                          ? `${report.ghostClients.candidates.length} quiet for 60+ days · ${formatCurrency(report.ghostClients.totalAtRiskRevenue, currency)} potential`
                          : `${report.ghostClients.retentionRatePercent}% repeat customers · All active`}
                      </span>
                    </div>
                  </div>
                  <Symbol
                    name="chevron_right"
                    size={18}
                    className={`${styles.accordionChevron} ${expandedKey === 'ghostClients' ? styles.accordionChevronOpen : ''}`}
                  />
                </button>

                {expandedKey === 'ghostClients' && (
                  <div className={styles.accordionBody}>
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
                                {client.daysSinceLastOrder} days ago · Est.{' '}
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
                      <p className={styles.bodyHint}>
                        No past customers have gone quiet for 60+ days.
                      </p>
                    )}
                  </div>
                )}
              </section>

              {/* 2. Deposits & Balances */}
              <section className={styles.accordionCard}>
                <button
                  type="button"
                  className={styles.accordionTrigger}
                  onClick={() => toggleSection('depositDiscipline')}
                  aria-expanded={expandedKey === 'depositDiscipline'}
                >
                  <div className={styles.accordionLeft}>
                    <span className={`${styles.diagIcon} ${styles.iconIndigo}`}>
                      <Symbol name="payments" size={18} />
                    </span>
                    <div className={styles.accordionText}>
                      <span className={styles.accordionTitle}>Deposits &amp; Balances</span>
                      <span className={styles.accordionSummary}>
                        {report.depositDiscipline.avgDepositPercent}% average deposit ·{' '}
                        {report.depositDiscipline.deliveredUnpaidAmount > 0
                          ? `${formatCurrency(report.depositDiscipline.deliveredUnpaidAmount, currency)} owed`
                          : '₦0 owed on delivered'}
                      </span>
                    </div>
                  </div>
                  <Symbol
                    name="chevron_right"
                    size={18}
                    className={`${styles.accordionChevron} ${expandedKey === 'depositDiscipline' ? styles.accordionChevronOpen : ''}`}
                  />
                </button>

                {expandedKey === 'depositDiscipline' && (
                  <div className={styles.accordionBody}>
                    <div className={styles.pillarRow}>
                      <div className={styles.pillarMeta}>
                        <span className={styles.pillarName}>Upfront Deposit Average</span>
                        <span className={styles.pillarScore}>
                          {report.depositDiscipline.avgDepositPercent}% (Goal: {report.depositDiscipline.benchmarkPercent}%)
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
                    <p className={styles.bodyHint}>
                      {report.depositDiscipline.deliveredUnpaidCount > 0
                        ? `${report.depositDiscipline.deliveredUnpaidCount} delivered ${report.depositDiscipline.deliveredUnpaidCount === 1 ? 'order still has' : 'orders still have'} an unpaid balance.`
                        : 'Collecting at least 60% upfront keeps fabric and labor paid for before cutting.'}
                    </p>
                    <button
                      type="button"
                      className={styles.inlineLinkBtn}
                      onClick={() => router.push(ROUTES.collections)}
                    >
                      <span>Open Collections</span>
                      <Symbol name="chevron_right" size={15} />
                    </button>
                  </div>
                )}
              </section>

              {/* 3. Fittings & Alterations */}
              <section className={styles.accordionCard}>
                <button
                  type="button"
                  className={styles.accordionTrigger}
                  onClick={() => toggleSection('fitAccuracy')}
                  aria-expanded={expandedKey === 'fitAccuracy'}
                >
                  <div className={styles.accordionLeft}>
                    <span className={`${styles.diagIcon} ${styles.iconViolet}`}>
                      <Symbol name="content_cut" size={18} />
                    </span>
                    <div className={styles.accordionText}>
                      <span className={styles.accordionTitle}>Fittings &amp; Alterations</span>
                      <span className={styles.accordionSummary}>
                        {report.fitAccuracy.evaluatedCount > 0
                          ? `${report.fitAccuracy.firstFitPercent}% fit right the first time · ${report.fitAccuracy.reworkCount} adjusted`
                          : 'Tracks automatically as you finish fittings'}
                      </span>
                    </div>
                  </div>
                  <Symbol
                    name="chevron_right"
                    size={18}
                    className={`${styles.accordionChevron} ${expandedKey === 'fitAccuracy' ? styles.accordionChevronOpen : ''}`}
                  />
                </button>

                {expandedKey === 'fitAccuracy' && (
                  <div className={styles.accordionBody}>
                    <p className={styles.bodyHint}>
                      {report.fitAccuracy.reworkCount > 0
                        ? `${report.fitAccuracy.reworkCount} completed ${report.fitAccuracy.reworkCount === 1 ? 'outfit' : 'outfits'} needed pin adjustments. Confirming measurements at intake saves extra bench time.`
                        : 'Every completed outfit passed fitting cleanly without extra alterations.'}
                    </p>
                    <button
                      type="button"
                      className={styles.inlineLinkBtn}
                      onClick={() => router.push(ROUTES.calendarWithFilter('fitting'))}
                    >
                      <span>View Fittings Schedule</span>
                      <Symbol name="chevron_right" size={15} />
                    </button>
                  </div>
                )}
              </section>

              {/* 4. Order Speed */}
              <section className={styles.accordionCard}>
                <button
                  type="button"
                  className={styles.accordionTrigger}
                  onClick={() => toggleSection('stageVelocity')}
                  aria-expanded={expandedKey === 'stageVelocity'}
                >
                  <div className={styles.accordionLeft}>
                    <span className={`${styles.diagIcon} ${styles.iconAmber}`}>
                      <Symbol name="schedule" size={18} />
                    </span>
                    <div className={styles.accordionText}>
                      <span className={styles.accordionTitle}>Order Speed</span>
                      <span className={styles.accordionSummary}>
                        {report.stageVelocity.overdueCount > 0
                          ? `${report.stageVelocity.overdueCount} overdue · ${report.stageVelocity.onTimeRatePercent}% on time`
                          : `${report.stageVelocity.onTimeRatePercent}% delivered on time`}
                      </span>
                    </div>
                  </div>
                  <Symbol
                    name="chevron_right"
                    size={18}
                    className={`${styles.accordionChevron} ${expandedKey === 'stageVelocity' ? styles.accordionChevronOpen : ''}`}
                  />
                </button>

                {expandedKey === 'stageVelocity' && (
                  <div className={styles.accordionBody}>
                    <div className={styles.stageList}>
                      {report.stageVelocity.stages.map((st) => {
                        const widthPct = Math.min(100, Math.round((st.avgDays / maxStageDays) * 100));
                        return (
                          <div key={st.stage} className={styles.stageRow}>
                            <div className={styles.stageTop}>
                              <span className={styles.stageNameWrap}>
                                <span>{st.label}</span>
                                {st.isBottleneck && (
                                  <span className={styles.slowTag}>Slowest</span>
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
                    <button
                      type="button"
                      className={styles.inlineLinkBtn}
                      onClick={() => router.push(ROUTES.production)}
                    >
                      <span>Open Production</span>
                      <Symbol name="chevron_right" size={15} />
                    </button>
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </PageLayout>
  );
}
