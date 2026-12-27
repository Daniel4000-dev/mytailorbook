import type { Customer, Order, OrderStatus } from './types';

export const SHOP_HEALTH_MIN_ORDERS = 5;
export const SHOP_HEALTH_MIN_CUSTOMERS = 3;
export const GHOST_CLIENT_INACTIVE_DAYS = 60;
export const DEPOSIT_BENCHMARK_PERCENT = 60;

export type ShopPosture = 'Strong' | 'Steady' | 'Needs Attention' | 'At Risk';
export type HealthPillarKey = 'ghostClients' | 'depositDiscipline' | 'fitAccuracy' | 'stageVelocity';

export interface GhostClientCandidate {
  id: string;
  fullName: string;
  whatsappNumber: string;
  lastOrderDate: string;
  daysSinceLastOrder: number;
  orderCount: number;
  estimatedRepeatValue: number;
  lastStyle?: string;
}

export interface StageVelocityStat {
  stage: Exclude<OrderStatus, 'Delivered'>;
  label: string;
  avgDays: number;
  activeCount: number;
  isBottleneck: boolean;
}

export interface HealthPillarSummary {
  key: HealthPillarKey;
  label: string;
  score: number; // 0-25
  maxScore: 25;
  status: 'healthy' | 'watch' | 'lagging';
  headline: string;
  detail: string;
  ctaLabel: string;
  ctaHref: string;
}

export interface ShopHealthReport {
  unlocked: boolean;
  ordersCount: number;
  customersCount: number;
  score: number; // 0-100
  posture: ShopPosture;
  hasUrgentLeak: boolean;
  topDrag: HealthPillarSummary;
  pillars: HealthPillarSummary[];
  ghostClients: {
    candidates: GhostClientCandidate[];
    totalAtRiskRevenue: number;
    retentionRatePercent: number;
    score: number;
  };
  depositDiscipline: {
    avgDepositPercent: number;
    benchmarkPercent: number;
    deliveredUnpaidAmount: number;
    deliveredUnpaidCount: number;
    ordersEvaluated: number;
    score: number;
  };
  fitAccuracy: {
    evaluatedCount: number;
    firstFitCount: number;
    reworkCount: number;
    firstFitPercent: number;
    score: number;
  };
  stageVelocity: {
    stages: StageVelocityStat[];
    bottleneckStage: StageVelocityStat | null;
    overdueCount: number;
    readyWaitingCount: number;
    onTimeRatePercent: number;
    score: number;
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

const STAGE_ORDER: Record<OrderStatus, number> = {
  Documented: 0,
  Cutting: 1,
  Sewing: 2,
  Ready: 3,
  Delivered: 4,
};

const ACTIVE_STAGES: Array<{ stage: Exclude<OrderStatus, 'Delivered'>; label: string }> = [
  { stage: 'Documented', label: 'Documented' },
  { stage: 'Cutting', label: 'Cutting' },
  { stage: 'Sewing', label: 'Sewing' },
  { stage: 'Ready', label: 'Ready for Pickup' },
];

const REWORK_NOTE_REGEX = /alteration|rework|adjust|pin|redo|remake|tight|loose/i;

function parseSafeTime(iso?: string): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function getPillarStatus(score: number): 'healthy' | 'watch' | 'lagging' {
  if (score >= 20) return 'healthy';
  if (score >= 13) return 'watch';
  return 'lagging';
}

export function hasEnoughShopHealthData(
  orders: Order[] | undefined | null,
  customers: Customer[] | undefined | null
): boolean {
  const validOrders = (orders ?? []).filter((o) => !o.isInternalBatch);
  const validCustomers = customers ?? [];
  return validOrders.length >= SHOP_HEALTH_MIN_ORDERS && validCustomers.length >= SHOP_HEALTH_MIN_CUSTOMERS;
}

export function computeShopHealth(
  ordersInput: Order[] | undefined | null,
  customersInput: Customer[] | undefined | null,
  nowMs: number = Date.now()
): ShopHealthReport {
  const orders = (ordersInput ?? []).filter((o) => !o.isInternalBatch);
  const customers = customersInput ?? [];
  const unlocked = hasEnoughShopHealthData(orders, customers);

  // ── 1. Ghost Clients (Silent Revenue Loss) ──
  const ordersByCustomer = new Map<string, Order[]>();
  for (const order of orders) {
    if (!order.customerId) continue;
    const list = ordersByCustomer.get(order.customerId) ?? [];
    list.push(order);
    ordersByCustomer.set(order.customerId, list);
  }

  const ghostCandidates: GhostClientCandidate[] = [];
  let customersWithOrders = 0;
  let repeatCustomers = 0;

  for (const customer of customers) {
    const custOrders = ordersByCustomer.get(customer.id) ?? [];
    if (custOrders.length === 0) continue;
    customersWithOrders += 1;
    if (custOrders.length >= 2) repeatCustomers += 1;

    const hasActiveOrder = custOrders.some((o) => o.status !== 'Delivered');
    if (hasActiveOrder) continue;

    let latestMs = 0;
    let latestOrder: Order | null = null;
    let totalSpend = 0;
    let billedCount = 0;

    for (const o of custOrders) {
      const t = parseSafeTime(o.updatedAt) ?? parseSafeTime(o.createdAt) ?? 0;
      if (t >= latestMs) {
        latestMs = t;
        latestOrder = o;
      }
      if (Number.isFinite(o.totalBill) && o.totalBill > 0) {
        totalSpend += o.totalBill;
        billedCount += 1;
      }
    }

    if (latestMs <= 0) continue;
    const daysSince = Math.floor((nowMs - latestMs) / DAY_MS);
    if (daysSince >= GHOST_CLIENT_INACTIVE_DAYS) {
      const avgOrderValue = billedCount > 0 ? Math.round(totalSpend / billedCount) : 0;
      ghostCandidates.push({
        id: customer.id,
        fullName: customer.fullName || 'Client',
        whatsappNumber: customer.whatsappNumber || '',
        lastOrderDate: new Date(latestMs).toISOString(),
        daysSinceLastOrder: daysSince,
        orderCount: custOrders.length,
        estimatedRepeatValue: avgOrderValue,
        lastStyle: latestOrder?.styleName || latestOrder?.orderDetails || undefined,
      });
    }
  }

  ghostCandidates.sort((a, b) => {
    if (b.estimatedRepeatValue !== a.estimatedRepeatValue) {
      return b.estimatedRepeatValue - a.estimatedRepeatValue;
    }
    return b.daysSinceLastOrder - a.daysSinceLastOrder;
  });

  const totalAtRiskRevenue = ghostCandidates.reduce((sum, c) => sum + c.estimatedRepeatValue, 0);
  const retentionRatePercent =
    customersWithOrders > 0 ? Math.round((repeatCustomers / customersWithOrders) * 100) : 0;

  let ghostScore = 25;
  if (customersWithOrders > 0) {
    const ghostRatio = ghostCandidates.length / customersWithOrders;
    ghostScore = clamp(Math.round(25 - ghostRatio * 22), 5, 25);
  }

  // ── 2. Deposit & Cash-Flow Discipline ──
  const billedOrders = orders.filter((o) => Number.isFinite(o.totalBill) && o.totalBill > 0);
  let depositRatioSum = 0;
  let deliveredUnpaidAmount = 0;
  let deliveredUnpaidCount = 0;

  for (const o of billedOrders) {
    const paid = Number.isFinite(o.depositPaid) ? Math.max(0, o.depositPaid) : 0;
    const ratio = clamp(paid / o.totalBill, 0, 1);
    depositRatioSum += ratio;

    if (o.status === 'Delivered' && o.totalBill - paid > 0) {
      deliveredUnpaidAmount += o.totalBill - paid;
      deliveredUnpaidCount += 1;
    }
  }

  const avgDepositPercent =
    billedOrders.length > 0 ? Math.round((depositRatioSum / billedOrders.length) * 100) : 0;

  let depositScore = 25;
  if (billedOrders.length > 0) {
    // 15 pts for deposit discipline vs 60% benchmark, 10 pts for zero unpaid delivered clothes
    const depositComponent = clamp((avgDepositPercent / DEPOSIT_BENCHMARK_PERCENT) * 15, 0, 15);
    const unpaidPenalty = Math.min(10, deliveredUnpaidCount * 3);
    depositScore = clamp(Math.round(depositComponent + (10 - unpaidPenalty)), 3, 25);
  }

  // ── 3. First-Fit Accuracy & Rework Drain ──
  const completedOrReadyOrders = orders.filter(
    (o) => o.status === 'Ready' || o.status === 'Delivered'
  );
  let reworkCount = 0;

  for (const o of completedOrReadyOrders) {
    const history = Array.isArray(o.statusHistory) ? o.statusHistory : [];
    let hadRework = false;
    let highestStageSeen = -1;

    for (const entry of history) {
      const stageKey = (entry.to ?? (entry as { status?: OrderStatus }).status) as OrderStatus | undefined;
      const rank = stageKey ? STAGE_ORDER[stageKey] : undefined;
      if (typeof rank === 'number') {
        if (highestStageSeen >= STAGE_ORDER.Ready && rank < STAGE_ORDER.Ready) {
          hadRework = true;
          break;
        }
        if (rank > highestStageSeen) {
          highestStageSeen = rank;
        }
      }
      const entryNote = (entry as { note?: string }).note;
      if (typeof entryNote === 'string' && REWORK_NOTE_REGEX.test(entryNote)) {
        hadRework = true;
        break;
      }
    }

    if (hadRework) reworkCount += 1;
  }

  const evaluatedCount = completedOrReadyOrders.length;
  const firstFitCount = Math.max(0, evaluatedCount - reworkCount);
  const firstFitPercent =
    evaluatedCount > 0 ? Math.round((firstFitCount / evaluatedCount) * 100) : 100;

  let fitScore = 20; // Neutral baseline when no orders reached Ready/Delivered yet
  if (evaluatedCount > 0) {
    fitScore = clamp(Math.round((firstFitPercent / 100) * 25), 4, 25);
  }

  // ── 4. Floor Bottleneck & Stage Velocity ──
  const stageDurations: Record<Exclude<OrderStatus, 'Delivered'>, number[]> = {
    Documented: [],
    Cutting: [],
    Sewing: [],
    Ready: [],
  };
  const stageActiveCounts: Record<Exclude<OrderStatus, 'Delivered'>, number> = {
    Documented: 0,
    Cutting: 0,
    Sewing: 0,
    Ready: 0,
  };

  let overdueCount = 0;
  let readyWaitingCount = 0;
  let ordersWithDueDate = 0;
  let onTimeOrders = 0;

  for (const o of orders) {
    if (o.status !== 'Delivered') {
      stageActiveCounts[o.status] += 1;
    }

    const dueMs = parseSafeTime(o.dueDate);
    if (dueMs !== null) {
      ordersWithDueDate += 1;
      if (o.status === 'Delivered') {
        const doneMs = parseSafeTime(o.updatedAt) ?? nowMs;
        if (doneMs <= dueMs + DAY_MS) onTimeOrders += 1;
      } else if (dueMs < nowMs) {
        overdueCount += 1;
      } else {
        onTimeOrders += 1;
      }
    }

    const history = Array.isArray(o.statusHistory) ? o.statusHistory : [];
    const sorted = [...history]
      .map((h) => ({
        status: (h.to ?? (h as unknown as { status?: OrderStatus }).status) as OrderStatus | undefined,
        ms: parseSafeTime(h.timestamp),
      }))
      .filter((h): h is { status: OrderStatus; ms: number } => Boolean(h.status) && h.ms !== null)
      .sort((a, b) => a.ms - b.ms);

    if (sorted.length > 0) {
      for (let i = 0; i < sorted.length; i += 1) {
        const curr = sorted[i];
        if (curr.status === 'Delivered') continue;
        const nextMs = i + 1 < sorted.length ? sorted[i + 1].ms : o.status === curr.status ? nowMs : null;
        if (nextMs !== null && nextMs >= curr.ms) {
          const days = (nextMs - curr.ms) / DAY_MS;
          stageDurations[curr.status].push(days);
          if (curr.status === 'Ready' && o.status === 'Ready' && days >= 5) {
            readyWaitingCount += 1;
          }
        }
      }
    } else if (o.status !== 'Delivered') {
      const startMs = parseSafeTime(o.createdAt);
      if (startMs !== null && nowMs >= startMs) {
        const days = (nowMs - startMs) / DAY_MS;
        stageDurations[o.status].push(days);
        if (o.status === 'Ready' && days >= 5) {
          readyWaitingCount += 1;
        }
      }
    }
  }

  let maxAvgDays = 0;
  const rawStages = ACTIVE_STAGES.map(({ stage, label }) => {
    const list = stageDurations[stage];
    const avgDays =
      list.length > 0 ? Math.round((list.reduce((s, d) => s + d, 0) / list.length) * 10) / 10 : 0;
    if (avgDays > maxAvgDays) maxAvgDays = avgDays;
    return {
      stage,
      label,
      avgDays,
      activeCount: stageActiveCounts[stage],
      isBottleneck: false,
    };
  });

  const stages: StageVelocityStat[] = rawStages.map((s) => ({
    ...s,
    isBottleneck: maxAvgDays >= 1 && s.avgDays === maxAvgDays,
  }));
  const bottleneckStage = stages.find((s) => s.isBottleneck) ?? null;

  const onTimeRatePercent =
    ordersWithDueDate > 0 ? Math.round((onTimeOrders / ordersWithDueDate) * 100) : 100;

  let velocityScore = 25;
  if (orders.length > 0) {
    const onTimeComponent = (onTimeRatePercent / 100) * 18;
    const stallPenalty = Math.min(7, overdueCount * 2 + readyWaitingCount);
    velocityScore = clamp(Math.round(onTimeComponent + (7 - stallPenalty)), 3, 25);
  }

  // ── Assemble Pillars & Overall Posture ──
  const pillars: HealthPillarSummary[] = [
    {
      key: 'ghostClients',
      label: 'Client Retention',
      score: ghostScore,
      maxScore: 25,
      status: getPillarStatus(ghostScore),
      headline:
        ghostCandidates.length > 0
          ? `${ghostCandidates.length} past ${ghostCandidates.length === 1 ? 'client has' : 'clients have'} gone quiet (60+ days)`
          : 'Zero silent client drop-off right now',
      detail:
        ghostCandidates.length > 0
          ? `Send a quick WhatsApp check-in to recover repeat orders without spending on ads.`
          : `${retentionRatePercent}% of active clients have already returned for repeat orders.`,
      ctaLabel: ghostCandidates.length > 0 ? 'Re-engage Clients' : 'View Customers',
      ctaHref: ghostCandidates.length > 0 ? '#ghost-clients' : '/customers',
    },
    {
      key: 'depositDiscipline',
      label: 'Cash & Deposits',
      score: depositScore,
      maxScore: 25,
      status: getPillarStatus(depositScore),
      headline:
        deliveredUnpaidCount > 0
          ? `${deliveredUnpaidCount} delivered ${deliveredUnpaidCount === 1 ? 'order still has' : 'orders still have'} an unpaid balance`
          : avgDepositPercent < DEPOSIT_BENCHMARK_PERCENT
            ? `Average upfront deposit is ${avgDepositPercent}% (target ${DEPOSIT_BENCHMARK_PERCENT}%+)`
            : `Strong ${avgDepositPercent}% upfront deposit discipline`,
      detail:
        avgDepositPercent < DEPOSIT_BENCHMARK_PERCENT
          ? 'Collecting 60%+ upfront stops you from funding fabrics and labor out of pocket.'
          : 'Clients are funding their orders cleanly before cutting starts.',
      ctaLabel: deliveredUnpaidCount > 0 ? 'Open Collections' : 'View Reports',
      ctaHref: deliveredUnpaidCount > 0 ? '/collections' : '/reports',
    },
    {
      key: 'fitAccuracy',
      label: 'First-Fit Accuracy',
      score: fitScore,
      maxScore: 25,
      status: getPillarStatus(fitScore),
      headline:
        evaluatedCount === 0
          ? 'No completed fittings evaluated yet'
          : reworkCount > 0
            ? `${reworkCount} of ${evaluatedCount} garments needed rework (${firstFitPercent}% first-fit pass)`
            : `${firstFitPercent}% clean first-fit pass rate across ${evaluatedCount} garments`,
      detail:
        reworkCount > 0
          ? 'Review measurement capture and cutting checks to cut unpaid alteration hours.'
          : 'Garments are moving cleanly from sewing to handover without costly rework loops.',
      ctaLabel: 'Review Fittings',
      ctaHref: '/calendar?filter=fitting',
    },
    {
      key: 'stageVelocity',
      label: 'Floor Bottleneck',
      score: velocityScore,
      maxScore: 25,
      status: getPillarStatus(velocityScore),
      headline:
        overdueCount > 0
          ? `${overdueCount} active ${overdueCount === 1 ? 'order is' : 'orders are'} past due date`
          : bottleneckStage
            ? `Slowest stage: ${bottleneckStage.label} (${bottleneckStage.avgDays}d avg)`
            : 'Workshop pipeline is moving smoothly',
      detail:
        readyWaitingCount > 0
          ? `${readyWaitingCount} finished ${readyWaitingCount === 1 ? 'garment has' : 'garments have'} been sitting Ready for 5+ days — nudge clients to pick up.`
          : `${onTimeRatePercent}% on-time delivery discipline across dated orders.`,
      ctaLabel: 'Open Production',
      ctaHref: '/production',
    },
  ];

  const totalScore = clamp(
    ghostScore + depositScore + fitScore + velocityScore,
    0,
    100
  );

  const posture: ShopPosture =
    totalScore >= 82
      ? 'Strong'
      : totalScore >= 65
        ? 'Steady'
        : totalScore >= 45
          ? 'Needs Attention'
          : 'At Risk';

  // Lowest-scoring pillar is the #1 drag right now
  const sortedByDrag = [...pillars].sort((a, b) => a.score - b.score);
  const topDrag = sortedByDrag[0];

  const hasUrgentLeak =
    unlocked &&
    (totalScore < 65 ||
      deliveredUnpaidCount >= 2 ||
      ghostCandidates.length >= 3 ||
      overdueCount >= 2 ||
      (evaluatedCount >= 3 && firstFitPercent < 70));

  return {
    unlocked,
    ordersCount: orders.length,
    customersCount: customers.length,
    score: totalScore,
    posture,
    hasUrgentLeak,
    topDrag,
    pillars,
    ghostClients: {
      candidates: ghostCandidates,
      totalAtRiskRevenue,
      retentionRatePercent,
      score: ghostScore,
    },
    depositDiscipline: {
      avgDepositPercent,
      benchmarkPercent: DEPOSIT_BENCHMARK_PERCENT,
      deliveredUnpaidAmount,
      deliveredUnpaidCount,
      ordersEvaluated: billedOrders.length,
      score: depositScore,
    },
    fitAccuracy: {
      evaluatedCount,
      firstFitCount,
      reworkCount,
      firstFitPercent,
      score: fitScore,
    },
    stageVelocity: {
      stages,
      bottleneckStage,
      overdueCount,
      readyWaitingCount,
      onTimeRatePercent,
      score: velocityScore,
    },
  };
}

