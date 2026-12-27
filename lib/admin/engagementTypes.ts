export type TailorCraftCategory =
  | 'cutting'
  | 'sewing'
  | 'measurement'
  | 'fitting'
  | 'pickup'
  | 'payment'
  | 'order'
  | 'client'
  | 'streak'
  | 'system';

export interface LiveCraftAction {
  id: string;
  shopId: string;
  shopName: string;
  orgId: string;
  businessMode: 'bespoke' | 'rtw' | 'hybrid';
  staffCount?: number;
  actorName: string;
  actionRaw: string;
  actionLabel: string;
  category: TailorCraftCategory;
  categoryIcon: string;
  details?: string;
  createdAt: string;
}

export interface AtRiskShop {
  shopId: string;
  shopName: string;
  orgId: string;
  businessMode: 'bespoke' | 'rtw' | 'hybrid';
  ownerName: string;
  ownerEmail: string | null;
  shopPhone?: string | null;
  subscriptionStatus: string;
  lastActiveAt: string | null;
  daysInactive: number;
  pendingOrdersCount: number;
  overdueOrdersCount: number;
  riskReason: string;
}

export interface StreakChampion {
  shopId: string;
  shopName: string;
  orgId: string;
  businessMode: 'bespoke' | 'rtw' | 'hybrid';
  currentStreak: number;
  longestStreak: number;
  freezesRemaining: number;
  xpPoints: number;
  lastActiveAt: string | null;
}

export interface PowerWorkshop {
  shopId: string;
  shopName: string;
  orgId: string;
  businessMode: 'bespoke' | 'rtw' | 'hybrid';
  totalActions7d: number;
  activityGrade: 'High' | 'Medium' | 'Low';
  actionBreakdown: { label: string; count: number }[];
  customerCount: number;
  orderCount: number;
}

export interface CirclePodMember {
  shopId: string;
  shopName: string;
  orgId: string;
  businessMode: 'bespoke' | 'rtw' | 'hybrid';
  streakCurrent: number;
  lastActiveAt: string | null;
  isActiveToday: boolean;
  isSabbatical: boolean;
  sabbaticalReason?: string;
}

export interface CirclePod {
  id: string;
  members: CirclePodMember[];
  sharedStreak: number;
  isCoOpSecuredToday: boolean;
  status: 'active' | 'partial' | 'sabbatical' | 'dormant';
  createdAt?: string;
}

export interface CircleTelemetry {
  totalPods: number;
  pairedWorkshopsCount: number;
  coOpSecuredTodayCount: number;
  sabbaticalCount: number;
  pods: CirclePod[];
}

export interface XpLedgerEntry {
  id: string;
  shopId: string;
  shopName: string;
  orgId: string;
  amount: number;
  actionType: string;
  description: string | null;
  createdAt: string;
}

export interface XpTierDistribution {
  apprenticeCount: number;   // < 500 XP
  artisanCount: number;      // 500 - 1,499 XP
  seniorCount: number;       // 1,500 - 3,499 XP
  masterTailorCount: number; // 3,500+ XP
  totalXpCirculating: number;
}

export interface XpTelemetry {
  tierDistribution: XpTierDistribution;
  recentLedger: XpLedgerEntry[];
}

export interface AdminShopLookup {
  id: string;
  name: string;
  orgId: string;
  businessMode: 'bespoke' | 'rtw' | 'hybrid';
  streakCurrent: number;
  streakBest: number;
  streakFreezes: number;
  xpPoints: number;
}

export interface FeatureUsageTelemetry {
  featureKey: string;
  name: string;
  description: string;
  icon: string;
  totalUsageAllTime: number;
  usageLast7d: number;
  usageLast24h: number;
  activeShops7d: number;
  activeShopsAllTime: number;
  adoptionRate: number;
  percentShare7d: number;
  rank: number;
  isTopFeature: boolean;
}

export type NewUserActivationStage =
  | 'stuck_no_customers'
  | 'stuck_no_orders'
  | 'stuck_no_progress'
  | 'activated';

export interface NewUserOnboardingItem {
  shopId: string;
  shopName: string;
  orgId: string;
  businessMode: 'bespoke' | 'rtw' | 'hybrid';
  shopPhone: string | null;
  subscriptionStatus: string;
  createdAt: string;
  daysSinceSignup: number;
  hasCustomers: boolean;
  hasOrders: boolean;
  hasProgressedOrder: boolean;
  hasPayments: boolean;
  customersCount: number;
  ordersCount: number;
  paymentsCount: number;
  activationStage: NewUserActivationStage;
  stuckSummary: string;
  suggestedWhatsAppText: string;
}

export type EstablishedHealthStatus = 'growing' | 'steady' | 'cooling_down' | 'dormant';

export interface EstablishedUserHealthItem {
  shopId: string;
  shopName: string;
  orgId: string;
  businessMode: 'bespoke' | 'rtw' | 'hybrid';
  shopPhone: string | null;
  subscriptionStatus: string;
  createdAt: string;
  tenureDays: number;
  totalCustomers: number;
  totalOrders: number;
  deliveredOrders: number;
  totalPayments: number;
  actionsLast7d: number;
  actionsPrev7d: number;
  lastActiveAt: string | null;
  healthStatus: EstablishedHealthStatus;
  healthNote: string;
  suggestedWhatsAppText: string;
}

export interface UpgradeDriverStat {
  source: string;
  label: string;
  intents: number;
  conversions: number;
  conversionRatePct: number;
}

export interface RecentUpgradeAttribution {
  id: string;
  shopId: string;
  shopName: string;
  orgId: string;
  source: string;
  label: string;
  status: string;
  createdAt: string;
}

export interface UserHealthTelemetry {
  newUsersSummary: {
    totalNew30d: number;
    withCustomers: number;
    withOrders: number;
    activated: number;
    stuckCount: number;
    activationRatePct: number;
  };
  newUsers: NewUserOnboardingItem[];
  establishedSummary: {
    totalEstablished: number;
    growingCount: number;
    steadyCount: number;
    coolingDownCount: number;
    dormantCount: number;
  };
  establishedUsers: EstablishedUserHealthItem[];
  upgradeDrivers?: UpgradeDriverStat[];
  recentUpgrades?: RecentUpgradeAttribution[];
}

export interface EngagementTelemetry {
  stickinessRatio: number; // DAU/MAU %
  onlineNow: number;       // active in last 15m
  dailyActive: number;     // DAU (last 24h)
  weeklyActive: number;    // WAU (last 7d)
  monthlyActive: number;   // MAU (last 30d)
  atRiskCount: number;
  activeStreaksCount: number;
  liveFeed: LiveCraftAction[];
  atRiskShops: AtRiskShop[];
  streakChampions: StreakChampion[];
  powerWorkshops: PowerWorkshop[];
  roleEngagement: { role: string; count: number }[];
  actionDistribution: { action: string; label: string; count: number }[];
  circleTelemetry: CircleTelemetry;
  xpTelemetry: XpTelemetry;
  featureTelemetry: FeatureUsageTelemetry[];
  userHealth?: UserHealthTelemetry;
  isXpSystemPluggedIn: boolean;
  allShopsList: AdminShopLookup[];
  lastRefreshedAt: string;
}

