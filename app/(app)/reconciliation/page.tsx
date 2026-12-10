'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useToast } from '@/contexts/ToastContext';
import { getExpensesByDate, addExpense, deleteExpense, updateExpense } from '@/app/actions/expenses';
import { getDailyRegisterSummary, type DailyRegisterSummary, type PaymentEntrySummary } from '@/app/actions/reconciliation';
import type { Expense, ExpenseCategory, PaymentMethod } from '@/lib/types';
import { getStaffDisplayRole } from '@/lib/types';
import { formatNumber, getCurrencySymbol, getShopCurrency } from '@/lib/formatters';
import { ROUTES } from '@/lib/routes';
import { APP_CONFIG } from '@/lib/config';
import PageLayout from '@/components/layout/PageLayout/PageLayout';
import TopBar from '@/components/layout/TopBar/TopBar';
import Symbol from '@/components/ui/Symbol/Symbol';
import Skeleton from '@/components/ui/Skeleton/Skeleton';
import EmptyState from '@/components/ui/EmptyState/EmptyState';
import BottomSheet from '@/components/ui/BottomSheet/BottomSheet';
import PermissionDenied from '@/components/ui/PermissionDenied/PermissionDenied';
import DesktopCashBookWorkspace from './_components/DesktopCashBookWorkspace';
import styles from './page.module.css';

const EXPENSE_CATEGORIES: {
  key: ExpenseCategory;
  label: string;
  shortLabel: string;
  icon: string;
}[] = [
    { key: 'material', label: 'Materials (Threads, Zips, Linings)', shortLabel: 'Materials', icon: 'content_cut' },
    { key: 'general', label: 'Fuel & Power (Generator, Electricity)', shortLabel: 'Fuel & Power', icon: 'bolt' },
    { key: 'labor', label: 'Staff Wages (Tailor & Machinist Pay)', shortLabel: 'Staff Wages', icon: 'payments' },
    { key: 'outsourced', label: 'Repairs & Needles (Service, Parts)', shortLabel: 'Repairs', icon: 'build' },
    { key: 'logistics', label: 'Delivery & Transport (Courier Fare)', shortLabel: 'Delivery', icon: 'local_shipping' },
  ];

const getLocalDateString = (d: Date = new Date()) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const RECON_EXPENSES_KEY = (shopId: string, dateStr: string) => `mtb_recon_expenses_${shopId}_${dateStr}`;
const RECON_REGISTER_KEY = (shopId: string, dateStr: string) => `mtb_recon_register_${shopId}_${dateStr}`;

export default function ShopExpensesPage() {
  const { currentShop, orders } = useData();
  const { user, isOwner } = useAuth();
  const router = useRouter();
  const { showToast } = useToast();

  const currencyCode = getShopCurrency(currentShop);
  const currencySymbol = getCurrencySymbol(currencyCode);

  const businessMode = currentShop?.businessMode || ((currentShop as any)?.business_mode) || 'bespoke';
  const isBespoke = businessMode === 'bespoke';
  const isRtw = businessMode === 'rtw';
  const isHybrid = businessMode === 'hybrid';

  // Selected date (Local YYYY-MM-DD)
  const [date, setDate] = useState<string>(() => getLocalDateString());

  // Instant SWR cache hydration
  const [cachedData] = useState(() => {
    if (typeof window === 'undefined') return { expenses: [], register: null };
    try {
      const today = getLocalDateString();
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('mtb_recon_expenses_') && key.endsWith(today)) {
          const expRaw = localStorage.getItem(key);
          const regKey = key.replace('mtb_recon_expenses_', 'mtb_recon_register_');
          const regRaw = localStorage.getItem(regKey);
          return {
            expenses: expRaw ? JSON.parse(expRaw) : [],
            register: regRaw ? JSON.parse(regRaw) : null,
          };
        }
      }
    } catch {}
    return { expenses: [], register: null };
  });

  const [expenses, setExpenses] = useState<Expense[]>(cachedData.expenses);
  const [dailyRegister, setDailyRegister] = useState<DailyRegisterSummary | null>(cachedData.register);
  const [activeTab, setActiveTab] = useState<'register' | 'expenses'>('expenses');
  const [physicalCount, setPhysicalCount] = useState<string>('');
  const [initialLoading, setInitialLoading] = useState(cachedData.expenses.length === 0 && !cachedData.register);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Category filter: 'all' | ExpenseCategory
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');

  // Quick Expense BottomSheet state (Create or Edit)
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [expDate, setExpDate] = useState<string>(date);
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('material');
  const [expMethod, setExpMethod] = useState<PaymentMethod>('cash');
  const [expDescription, setExpDescription] = useState('');
  const [expOrderId, setExpOrderId] = useState<string>('');
  const [isSubmittingExpense, setIsSubmittingExpense] = useState(false);

  // Safe pending deletions tracker across unmounts
  const pendingDeletionsRef = React.useRef<Map<string, { timer: NodeJS.Timeout; undone: boolean }>>(new Map());

  useEffect(() => {
    return () => {
      pendingDeletionsRef.current.forEach((item, id) => {
        clearTimeout(item.timer);
        if (!item.undone && currentShop?.id) {
          deleteExpense(id, currentShop.id).catch(console.error);
        }
      });
      pendingDeletionsRef.current.clear();
    };
  }, [currentShop?.id]);

  // Sync cache on local updates
  useEffect(() => {
    if (typeof window !== 'undefined' && currentShop?.id && !initialLoading) {
      try {
        localStorage.setItem(RECON_EXPENSES_KEY(currentShop.id, date), JSON.stringify(expenses));
        if (dailyRegister) {
          localStorage.setItem(RECON_REGISTER_KEY(currentShop.id, date), JSON.stringify(dailyRegister));
        }
      } catch {}
    }
  }, [expenses, dailyRegister, currentShop?.id, date, initialLoading]);

  // Fetch daily register and expenses for selected date (SWR background revalidation)
  useEffect(() => {
    if (!currentShop?.id) return;
    let isMounted = true;

    // Check specific cache for this shop + date first
    if (typeof window !== 'undefined') {
      try {
        const expCache = localStorage.getItem(RECON_EXPENSES_KEY(currentShop.id, date));
        const regCache = localStorage.getItem(RECON_REGISTER_KEY(currentShop.id, date));
        if (expCache || regCache) {
          if (expCache) setExpenses(JSON.parse(expCache));
          if (regCache) setDailyRegister(JSON.parse(regCache));
          setInitialLoading(false);
        }
      } catch {}
    }

    async function fetchData() {
      setIsRefreshing(true);
      try {
        const [expensesData, registerData] = await Promise.all([
          getExpensesByDate(currentShop!.id, date),
          getDailyRegisterSummary(currentShop!.id, date).catch(() => null),
        ]);
        if (isMounted) {
          const validExpenses = expensesData || [];
          setExpenses(validExpenses);
          if (registerData) {
            setDailyRegister(registerData);
          }
          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem(RECON_EXPENSES_KEY(currentShop!.id, date), JSON.stringify(validExpenses));
              if (registerData) {
                localStorage.setItem(RECON_REGISTER_KEY(currentShop!.id, date), JSON.stringify(registerData));
              }
            } catch {}
          }
        }
      } catch (err) {
        console.error('Failed to fetch daily register and expenses', err);
      } finally {
        if (isMounted) {
          setInitialLoading(false);
          setIsRefreshing(false);
        }
      }
    }

    fetchData();

    return () => {
      isMounted = false;
    };
  }, [currentShop?.id, date]);

  // Calculations
  const totalDayExpense = useMemo(
    () => expenses.reduce((sum, e) => sum + e.amount, 0),
    [expenses]
  );

  // Cash vs Transfer Breakdown (Crucial for Drawer Reconciliation)
  const cashTotal = useMemo(
    () => expenses.filter((e) => (e.method || 'cash') === 'cash').reduce((sum, e) => sum + e.amount, 0),
    [expenses]
  );

  const transferTotal = useMemo(
    () => expenses.filter((e) => e.method === 'transfer').reduce((sum, e) => sum + e.amount, 0),
    [expenses]
  );

  // Category Totals
  const materialsTotal = useMemo(
    () => expenses.filter((e) => e.category === 'material').reduce((sum, e) => sum + e.amount, 0),
    [expenses]
  );

  const fuelTotal = useMemo(
    () => expenses.filter((e) => e.category === 'general').reduce((sum, e) => sum + e.amount, 0),
    [expenses]
  );

  const wagesTotal = useMemo(
    () => expenses.filter((e) => e.category === 'labor').reduce((sum, e) => sum + e.amount, 0),
    [expenses]
  );

  const repairsTotal = useMemo(
    () => expenses.filter((e) => e.category === 'outsourced').reduce((sum, e) => sum + e.amount, 0),
    [expenses]
  );

  const deliveryTotal = useMemo(
    () => expenses.filter((e) => e.category === 'logistics').reduce((sum, e) => sum + e.amount, 0),
    [expenses]
  );

  // Dynamic localized quick amounts
  const quickAmounts = useMemo(() => {
    const curr = currencyCode.toUpperCase();
    if (['USD', 'EUR', 'GBP'].includes(curr)) {
      return [5, 10, 20, 50];
    }
    return [1000, 2000, 5000, 10000];
  }, [currencyCode]);

  // Dynamic localized presets using workshop currency
  const workshopPresets = useMemo(() => {
    const curr = currencyCode.toUpperCase();
    const isWestern = ['USD', 'EUR', 'GBP'].includes(curr);
    return [
      {
        label: `Fuel (${currencySymbol}${formatNumber(isWestern ? 20 : 5000)})`,
        amount: isWestern ? '20' : '5000',
        category: 'general' as ExpenseCategory,
        description: 'Generator Fuel',
        method: 'cash' as PaymentMethod,
      },
      {
        label: 'Threads & Zips',
        amount: isWestern ? '15' : '3000',
        category: 'material' as ExpenseCategory,
        description: 'Sewing threads & zips',
        method: 'cash' as PaymentMethod,
      },
      {
        label: 'Staff Pay',
        amount: '',
        category: 'labor' as ExpenseCategory,
        description: 'Tailor wage',
        method: 'transfer' as PaymentMethod,
      },
      {
        label: 'Delivery Fare',
        amount: isWestern ? '10' : '2000',
        category: 'logistics' as ExpenseCategory,
        description: 'Delivery dispatch fare',
        method: 'cash' as PaymentMethod,
      },
    ];
  }, [currencySymbol, currentShop?.currency]);

  // Sorted active orders for job-costing dropdown
  const selectableOrders = useMemo(() => {
    if (!orders) return [];
    const inProgress = orders.filter((o) => o.status !== 'Delivered');
    const others = orders.filter((o) => o.status === 'Delivered');
    const list = [...inProgress, ...others].slice(0, 50);
    if (expOrderId && !list.some((o) => o.id === expOrderId)) {
      const match = orders.find((o) => o.id === expOrderId);
      if (match) list.unshift(match);
    }
    return list;
  }, [orders, expOrderId]);

  // Filtered expenses
  const filteredExpenses = useMemo(() => {
    if (categoryFilter === 'all') return expenses;
    return expenses.filter((e) => e.category === categoryFilter);
  }, [expenses, categoryFilter]);

  // Date Navigator Helpers
  const todayStr = useMemo(() => getLocalDateString(), []);
  const yesterdayStr = useMemo(() => {
    const y = new Date();
    y.setDate(y.getDate() - 1);
    return getLocalDateString(y);
  }, []);
  const tomorrowStr = useMemo(() => {
    const t = new Date();
    t.setDate(t.getDate() + 1);
    return getLocalDateString(t);
  }, []);

  const changeDate = (days: number) => {
    const [y, m, d] = date.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d + days);
    setDate(getLocalDateString(dateObj));
  };

  const isToday = date === todayStr;
  const isYesterday = date === yesterdayStr;
  const isTomorrow = date === tomorrowStr;

  const displayDateText = useMemo(() => {
    if (isToday) return 'Today';
    if (isYesterday) return 'Yesterday';
    if (isTomorrow) return 'Tomorrow';
    const [y, m, d] = date.split('-').map(Number);
    const localDate = new Date(y, m - 1, d);
    return localDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  }, [date, isToday, isYesterday, isTomorrow]);

  // Open Create Modal
  const handleOpenCreateModal = (preset?: {
    amount?: string;
    category?: ExpenseCategory;
    description?: string;
    method?: PaymentMethod;
  }) => {
    setEditingExpenseId(null);
    setExpDate(date);
    setExpAmount(preset?.amount || '');
    setExpCategory(preset?.category || (categoryFilter !== 'all' ? categoryFilter : 'material'));
    setExpMethod(preset?.method || 'cash');
    setExpDescription(preset?.description || '');
    setExpOrderId('');
    setExpenseModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEditModal = (expense: Expense) => {
    setEditingExpenseId(expense.id);
    setExpDate(expense.date || date);
    setExpAmount(expense.amount.toString());
    setExpCategory(expense.category);
    setExpMethod(expense.method || 'cash');
    setExpDescription(expense.description || '');
    setExpOrderId(expense.orderId || '');
    setExpenseModalOpen(true);
  };

  // Real-time input sanitizer: numbers and max 1 decimal point
  const handleAmountChange = (raw: string) => {
    const clean = raw.replace(/[^0-9.]/g, '');
    const parts = clean.split('.');
    const sanitized = parts[0] + (parts.length > 1 ? '.' + parts.slice(1).join('') : '');
    setExpAmount(sanitized);
  };

  // Drawer Inflows & Balancing Calculations
  const drawerCashInflow = dailyRegister?.drawer.cashInflow || 0;
  const drawerCashOutflow = dailyRegister?.drawer.cashOutflow || cashTotal;
  const expectedDrawerCash = dailyRegister?.drawer.expectedCash ?? (drawerCashInflow - drawerCashOutflow);

  const physicalCountNum = parseFloat(physicalCount.replace(/[^0-9.]/g, ''));
  const hasCountInput = !isNaN(physicalCountNum) && physicalCount.trim() !== '';
  const drawerDiff = hasCountInput ? physicalCountNum - expectedDrawerCash : 0;
  const reconcileStatus = !hasCountInput
    ? 'awaiting'
    : drawerDiff === 0
    ? 'balanced'
    : drawerDiff > 0
    ? 'surplus'
    : 'shortfall';

  // 1-Tap Copy WhatsApp Daily Reconciliation Summary
  const handleShareSummary = () => {
    const shopName = currentShop?.name || 'Workshop';
    const statusText =
      reconcileStatus === 'balanced'
        ? 'Balanced'
        : reconcileStatus === 'surplus'
        ? `Surplus (+${currencySymbol}${formatNumber(drawerDiff)})`
        : reconcileStatus === 'shortfall'
        ? `Shortfall (-${currencySymbol}${formatNumber(Math.abs(drawerDiff))})`
        : 'Not Counted';

    const lines = [
      `Daily Register & Cash Closing — ${displayDateText} (${date})`,
      `${shopName}`,
      ``,
      `CASH IN DRAWER:`,
      `• Expected Cash: ${currencySymbol}${formatNumber(expectedDrawerCash)}`,
      ...(hasCountInput
        ? [`• Counted Cash: ${currencySymbol}${formatNumber(physicalCountNum)} (${statusText})`]
        : []),
      `• Cash Inflow to Drawer: +${currencySymbol}${formatNumber(drawerCashInflow)}`,
      `• Petty Cash Paid Out: -${currencySymbol}${formatNumber(drawerCashOutflow)}`,
      ``,
      `COLLECTIONS & INFLOWS:`,
      ...(isRtw
        ? []
        : [
            `• Bespoke Order Deposits: ${currencySymbol}${formatNumber(dailyRegister?.inflows.bespoke.total || 0)} (${dailyRegister?.inflows.bespoke.orderCount || 0} commissions)`,
            `  - Cash: ${currencySymbol}${formatNumber(dailyRegister?.inflows.bespoke.cash || 0)}`,
            `  - Transfer: ${currencySymbol}${formatNumber(dailyRegister?.inflows.bespoke.transfer || 0)}`,
          ]),
      ...(isBespoke
        ? []
        : [
            `• Showroom RTW Sales: ${currencySymbol}${formatNumber(dailyRegister?.inflows.showroom.total || 0)} (${dailyRegister?.inflows.showroom.orderCount || 0} sales)`,
            `  - Cash: ${currencySymbol}${formatNumber(dailyRegister?.inflows.showroom.cash || 0)}`,
            `  - POS / Card: ${currencySymbol}${formatNumber(dailyRegister?.inflows.showroom.pos || 0)}`,
            `  - Transfer: ${currencySymbol}${formatNumber(dailyRegister?.inflows.showroom.transfer || 0)}`,
          ]),
      `• Total Daily Collections: ${currencySymbol}${formatNumber(dailyRegister?.inflows.total || 0)}`,
      ``,
      `EXPENSES & OUTFLOWS (${expenses.length}):`,
      `• Cash from Drawer: ${currencySymbol}${formatNumber(drawerCashOutflow)}`,
      `• Bank Transfers: ${currencySymbol}${formatNumber(transferTotal)}`,
      `• Total Expenses: ${currencySymbol}${formatNumber(totalDayExpense)}`,
      ``,
      ...expenses.map(
        (e) =>
          `• ${e.description || 'Cost'}: ${currencySymbol}${formatNumber(e.amount)} (${e.method === 'transfer' ? 'Transfer' : 'Cash'})`
      ),
      ``,
      `Logged with ${APP_CONFIG.name}`,
    ];

    const text = lines.join('\n');
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      showToast('Daily closing summary copied! Ready to paste into WhatsApp', 'success');
    } else {
      showToast('Could not access clipboard', 'error');
    }
  };

  // Quick Amount Add
  const handleAddQuickAmount = (val: number) => {
    const current = parseFloat(expAmount.replace(/[^0-9.]/g, '')) || 0;
    setExpAmount((current + val).toString());
  };

  // Delete Expense with Instant 6-Second Undo
  const handleDeleteExpense = async (id: string) => {
    const deletedIndex = expenses.findIndex((e) => e.id === id);
    const expenseToDelete = expenses[deletedIndex];
    if (!expenseToDelete) return;

    // Optimistically remove from state
    const updated = expenses.filter((e) => e.id !== id);
    setExpenses(updated);

    const pendingItem = { timer: null as any, undone: false };

    showToast(
      `Expense of ${currencySymbol}${formatNumber(expenseToDelete.amount)} removed`,
      'info',
      {
        label: 'Undo',
        onClick: async () => {
          pendingItem.undone = true;
          if (pendingItem.timer) clearTimeout(pendingItem.timer);
          pendingDeletionsRef.current.delete(id);
          setExpenses((prev) => {
            const copy = [...prev];
            copy.splice(deletedIndex >= 0 ? deletedIndex : 0, 0, expenseToDelete);
            return copy;
          });
          showToast('Expense restored', 'success');
        },
      }
    );

    pendingItem.timer = setTimeout(async () => {
      if (!pendingItem.undone && currentShop?.id) {
        pendingDeletionsRef.current.delete(id);
        try {
          await deleteExpense(id, currentShop.id);
        } catch (err) {
          console.error('Failed to delete expense from server', err);
          setExpenses((prev) => {
            const copy = [...prev];
            copy.splice(deletedIndex >= 0 ? deletedIndex : 0, 0, expenseToDelete);
            return copy;
          });
          showToast('Could not delete expense from server. Restored.', 'error');
        }
      }
    }, 6200);

    pendingDeletionsRef.current.set(id, pendingItem);
  };

  // Handle Quick Expense Submission
  const handleRecordExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseFloat(expAmount.replace(/[^0-9.]/g, ''));
    if (isNaN(numAmount) || numAmount <= 0) {
      showToast('Please enter a valid expense amount', 'error');
      return;
    }

    if (!currentShop?.id) return;
    setIsSubmittingExpense(true);

    const desc = expDescription.trim() || EXPENSE_CATEGORIES.find((c) => c.key === expCategory)?.shortLabel || 'Workshop Expense';
    const targetDate = expDate || date;
    const editId = editingExpenseId;
    const previousExpense = editId ? expenses.find((item) => item.id === editId) : null;
    const tempId = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `00000000-0000-4000-8000-${Date.now().toString(16).padStart(12, '0')}`;

    const optimisticExp: Expense = {
      id: editId || tempId,
      shopId: currentShop.id,
      amount: numAmount,
      category: expCategory,
      description: desc,
      date: targetDate,
      method: expMethod,
      orderId: expOrderId || undefined,
      createdAt: new Date().toISOString(),
    };

    setExpenseModalOpen(false);
    setExpAmount('');
    setExpDescription('');
    setEditingExpenseId(null);

    if (editId) {
      if (targetDate === date) {
        setExpenses((prev) => prev.map((item) => (item.id === editId ? optimisticExp : item)));
        showToast('Expense updated!', 'success');
      } else {
        setExpenses((prev) => prev.filter((item) => item.id !== editId));
        showToast(`Expense updated and moved to ${targetDate}`, 'success', {
          label: 'View Date',
          onClick: () => setDate(targetDate),
        });
      }
    } else {
      if (targetDate === date) {
        setExpenses((prev) => [optimisticExp, ...prev]);
        showToast(`Expense of ${currencySymbol}${formatNumber(numAmount)} saved!`, 'success');
      } else {
        showToast(`Expense of ${currencySymbol}${formatNumber(numAmount)} saved for ${targetDate}`, 'success', {
          label: 'View Date',
          onClick: () => setDate(targetDate),
        });
      }
    }

    try {
      if (editId) {
        await updateExpense(editId, currentShop.id, {
          amount: numAmount,
          category: expCategory,
          description: desc,
          date: targetDate,
          method: expMethod,
          orderId: expOrderId || undefined,
        });
      } else {
        const savedExp = await addExpense({
          shopId: currentShop.id,
          amount: numAmount,
          category: expCategory,
          description: desc,
          date: targetDate,
          method: expMethod,
          orderId: expOrderId || undefined,
        });
        setExpenses((prev) => prev.map((item) => (item.id === tempId ? (savedExp as Expense) : item)));
      }
    } catch (err: any) {
      console.warn('Expense sync error', err);
      if (editId && previousExpense) {
        setExpenses((prev) => prev.map((item) => (item.id === editId ? previousExpense : item)));
      } else if (!editId) {
        setExpenses((prev) => prev.filter((item) => item.id !== tempId));
      }
      showToast('Could not save expense to server. Please check your connection.', 'error');
    } finally {
      setIsSubmittingExpense(false);
    }
  };

  // Role Gate: Inclusive Permission Screen for Authorized Workshop Staff (after all hooks)
  if (user && !isOwner && user.role !== 'Accountant') {
    return (
      <PageLayout width="narrow">
        <PermissionDenied
          requiredRole="owner_or_accountant"
          shopName={currentShop?.name}
          currentRoleTitle={getStaffDisplayRole(user)}
        />
      </PageLayout>
    );
  }

  return (
    <PageLayout
      width="full"
      header={
        <div className={styles.mobileHeader}>
          <TopBar
            title="Shop Expenses"
            subtitle="Daily cash drawer & petty expenses"
            showBack
            onBack={() => {
              if (typeof window !== 'undefined' && window.history.length > 1) {
                router.back();
              } else {
                router.push(ROUTES.dashboard);
              }
            }}
            rightAction={
              <button
                type="button"
                className={styles.headerReportsBtn}
                onClick={() => router.push(ROUTES.reports)}
                title="View Monthly Profit & Loss Reports"
              >
                <Symbol name="monitoring" size={15} />
                <span>Reports</span>
              </button>
            }
          />
        </div>
      }
    >
      {/* Mobile Layout (< 1024px) — 100% Untouched */}
      <div className={styles.mobileOnly}>
        <div className={styles.container}>
        {/* ── 1. CLEAN DATE STRIP ── */}
        <section className={styles.dateBar}>
          <div className={styles.dateBarCenter}>
            <button
              type="button"
              className={styles.chevronBtn}
              onClick={() => changeDate(-1)}
              aria-label="Previous day"
            >
              <Symbol name="chevron_left" size={18} />
            </button>

            <label className={styles.calendarPickerBtn} htmlFor="reconDateInput">
              <Symbol name="calendar_today" size={13} />
              <span className={styles.displayDateLabel}>{displayDateText}</span>
              <input
                id="reconDateInput"
                type="date"
                className={styles.hiddenDateInput}
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
              />
            </label>

            <button
              type="button"
              className={styles.chevronBtn}
              onClick={() => changeDate(1)}
              aria-label="Next day"
            >
              <Symbol name="chevron_right" size={18} />
            </button>
          </div>

          <div className={styles.dateBarRight}>
            {!isToday && (
              <button
                type="button"
                className={styles.todayJumpBtn}
                onClick={() => setDate(todayStr)}
              >
                Today
              </button>
            )}

            {expenses.length > 0 && (
              <button
                type="button"
                className={styles.shareSummaryBtn}
                onClick={handleShareSummary}
                title="Copy WhatsApp-ready reconciliation summary"
                aria-label="Share summary on WhatsApp"
              >
                <Symbol name="share" size={13} />
                <span>Share</span>
              </button>
            )}
          </div>
        </section>

        {initialLoading ? (
          <div className={styles.skeletonContainer}>
            {/* Hero Card Skeleton */}
            <div className={styles.skeletonHeroCard}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <Skeleton width="180px" height={14} borderRadius={6} />
                <Skeleton width="90px" height={14} borderRadius={6} />
              </div>
              <Skeleton width="220px" height={38} borderRadius={8} style={{ marginBottom: 18 }} />
              <div style={{ display: 'flex', gap: 12 }}>
                <Skeleton width="50%" height={50} borderRadius={10} />
                <Skeleton width="50%" height={50} borderRadius={10} />
              </div>
            </div>

            {/* Balancing Card Skeleton */}
            <div className={styles.skeletonHeroCard}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <Skeleton width="160px" height={16} borderRadius={6} />
                <Skeleton width="100px" height={24} borderRadius={12} />
              </div>
              <Skeleton width="100%" height={44} borderRadius={10} />
            </div>

            {/* Tabs Skeleton */}
            <div style={{ display: 'flex', gap: 8, margin: '4px 0' }}>
              <Skeleton width="120px" height={36} borderRadius={20} />
              <Skeleton width="120px" height={36} borderRadius={20} />
            </div>

            {/* Rows Skeleton */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Skeleton width="100%" height={68} borderRadius={12} />
              <Skeleton width="100%" height={68} borderRadius={12} />
              <Skeleton width="100%" height={68} borderRadius={12} />
            </div>
          </div>
        ) : (
          <>
            {/* ── VIEW SWITCH: EXPENSES vs CASH DRAWER & SALES ── */}
            <div className={styles.viewSwitchBar} role="tablist" aria-label="Reconciliation view">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'expenses'}
                className={`${styles.viewSwitchBtn} ${activeTab === 'expenses' ? styles.viewSwitchBtnActive : ''}`}
                onClick={() => setActiveTab('expenses')}
              >
                <Symbol name="receipt_long" size={15} />
                <span>Shop Expenses ({expenses.length})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'register'}
                className={`${styles.viewSwitchBtn} ${activeTab === 'register' ? styles.viewSwitchBtnActive : ''}`}
                onClick={() => setActiveTab('register')}
              >
                <Symbol name="point_of_sale" size={15} />
                <span>Cash Drawer &amp; Sales ({dailyRegister?.payments.length || 0})</span>
              </button>
            </div>

            {activeTab === 'expenses' ? (
              <>
                {/* ── 2. CLEAN EXPENSES HERO CARD ── */}
                <section className={styles.summaryDeck}>
                  <div className={styles.summaryDeckHeader}>
                    <span className={styles.summaryEyebrow}>
                      Total Expenses · {displayDateText}
                    </span>
                    {isRefreshing && (
                      <span className={styles.refreshPulse} title="Syncing...">
                        <Symbol name="progress_activity" size={12} className="global-spinner" />
                      </span>
                    )}
                  </div>

                  <div className={styles.mainAmountRow}>
                    <span className={styles.mainAmountNumeral} style={{ color: '#DC2626' }}>
                      {currencySymbol}{formatNumber(totalDayExpense)}
                    </span>
                    <span className={styles.countBadge}>
                      {expenses.length} expense{expenses.length === 1 ? '' : 's'} logged
                    </span>
                  </div>

                  <div className={styles.drawerSplitStrip}>
                    <div className={styles.drawerSegment}>
                      <span className={styles.dotCash} />
                      <div className={styles.drawerTextCol}>
                        <span className={styles.drawerLabel}>Paid from Cash Drawer</span>
                        <strong className={styles.drawerValue}>
                          {currencySymbol}{formatNumber(drawerCashOutflow)}
                        </strong>
                      </div>
                    </div>

                    <div className={styles.drawerSplitDivider} />

                    <div className={styles.drawerSegment}>
                      <span className={styles.dotTransfer} />
                      <div className={styles.drawerTextCol}>
                        <span className={styles.drawerLabel}>Bank Transfer / POS</span>
                        <strong className={styles.drawerValue}>
                          {currencySymbol}{formatNumber(Math.max(0, totalDayExpense - drawerCashOutflow))}
                        </strong>
                      </div>
                    </div>
                  </div>
                </section>

                {/* ── 3. PRIMARY ACTION ── */}
                <div className={styles.actionSection}>
                  <button
                    type="button"
                    className={styles.primaryActionBtn}
                    onClick={() => handleOpenCreateModal()}
                  >
                    <Symbol name="add" size={18} />
                    <span>Record Expense</span>
                  </button>
                </div>

                {/* ── 4. CATEGORY FILTER (Decluttered — only shown when entries exist) ── */}
                {expenses.length > 0 && (
                  <div className={styles.filterBarWrapper} role="tablist" aria-label="Filter expenses by category">
                    <div className={styles.filterBar}>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={categoryFilter === 'all'}
                        className={`${styles.filterPill} ${categoryFilter === 'all' ? styles.filterPillActive : ''}`}
                        onClick={() => setCategoryFilter('all')}
                      >
                        <span>All</span>
                        <span className={styles.filterCount}>{expenses.length}</span>
                      </button>
                      {EXPENSE_CATEGORIES.map((cat) => {
                        const count = expenses.filter((e) => e.category === cat.key).length;
                        const isActive = categoryFilter === cat.key;
                        if (count === 0 && categoryFilter !== cat.key) return null;
                        return (
                          <button
                            key={cat.key}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            className={`${styles.filterPill} ${isActive ? styles.filterPillActive : ''}`}
                            onClick={() => setCategoryFilter(isActive ? 'all' : cat.key)}
                          >
                            <Symbol name={cat.icon} size={13} />
                            <span>{cat.shortLabel}</span>
                            {count > 0 && <span className={styles.filterCount}>{count}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* ── 5. CLEAN LEDGER SECTION ── */}
                <section className={styles.ledgerSection}>
                  {filteredExpenses.length === 0 ? (
                    <div className={styles.emptyContainer}>
                      <EmptyState
                        icon={<Symbol name="receipt_long" size={32} />}
                        title={
                          categoryFilter !== 'all' && expenses.length > 0
                            ? `No ${EXPENSE_CATEGORIES.find((c) => c.key === categoryFilter)?.shortLabel || ''} Expenses`
                            : `No Expenses Logged on this Date`
                        }
                        description={
                          categoryFilter !== 'all' && expenses.length > 0
                            ? `No ${EXPENSE_CATEGORIES.find((c) => c.key === categoryFilter)?.shortLabel.toLowerCase() || ''} expenses found for ${displayDateText}.`
                            : `No workshop payouts or material purchases recorded for ${displayDateText}.`
                        }
                        action={{
                          label: categoryFilter !== 'all' && expenses.length > 0 ? 'Show All Expenses' : 'Record Expense',
                          onClick: categoryFilter !== 'all' && expenses.length > 0 ? () => setCategoryFilter('all') : () => handleOpenCreateModal(),
                        }}
                      />

                      {/* 1-Tap Quick Presets shown contextually in Empty State */}
                      {categoryFilter === 'all' && (
                        <div className={styles.emptyPresetsBlock}>
                          <span className={styles.emptyPresetsTitle}>Quick 1-tap log:</span>
                          <div className={styles.emptyPresetsGrid}>
                            {workshopPresets.map((p, idx) => (
                              <button
                                key={idx}
                                type="button"
                                className={styles.emptyPresetBtn}
                                onClick={() =>
                                  handleOpenCreateModal({
                                    amount: p.amount,
                                    category: p.category,
                                    description: p.description,
                                    method: p.method,
                                  })
                                }
                              >
                                <span className={styles.emptyPresetIcon}>
                                  <Symbol
                                    name={EXPENSE_CATEGORIES.find((c) => c.key === p.category)?.icon || 'receipt'}
                                    size={16}
                                  />
                                </span>
                                <div className={styles.emptyPresetText}>
                                  <strong className={styles.emptyPresetLabel}>{p.label}</strong>
                                  <span className={styles.emptyPresetDesc}>{p.description}</span>
                                </div>
                                <span className={styles.emptyPresetAmt}>
                                  +{currencySymbol}{formatNumber(parseInt(p.amount, 10))}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className={styles.ledgerCard}>
                      {filteredExpenses.map((e) => {
                        const cat = EXPENSE_CATEGORIES.find((c) => c.key === e.category);
                        const isCashDrawer = e.method === 'cash';

                        return (
                          <div
                            key={e.id}
                            className={styles.ledgerRow}
                            onClick={() => handleOpenEditModal(e)}
                            style={{ cursor: 'pointer' }}
                            title="Click to edit expense"
                          >
                            <div className={styles.ledgerLeft}>
                              <div className={styles.expenseItemIconWrap}>
                                <Symbol name={cat?.icon || 'receipt'} size={17} />
                              </div>
                              <div className={styles.ledgerDetails}>
                                <span className={styles.ledgerTitle}>{e.description}</span>
                                <div className={styles.ledgerMeta}>
                                  <span className={styles.categoryBadge}>{cat?.shortLabel || 'Expense'}</span>
                                  <span className={styles.metaDot}>·</span>
                                  <span className={`${styles.methodBadge} ${isCashDrawer ? styles.methodCash : styles.methodTransfer}`}>
                                    {isCashDrawer ? 'Cash Drawer' : 'Bank Transfer'}
                                  </span>
                                  {e.orderId && (
                                    <>
                                      <span className={styles.metaDot}>·</span>
                                      <span className={styles.metaOrderInfo}>Order #{e.orderId.slice(-4).toUpperCase()}</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className={styles.ledgerRight}>
                              <span className={styles.ledgerAmount}>
                                −{currencySymbol}{formatNumber(e.amount)}
                              </span>

                              <button
                                type="button"
                                className={styles.rowDeleteQuickBtn}
                                onClick={(evt) => {
                                  evt.stopPropagation();
                                  handleDeleteExpense(e.id);
                                }}
                                aria-label="Delete expense"
                                title="Delete expense"
                              >
                                <Symbol name="delete" size={14} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            ) : (
              <>
                {/* ── CASH DRAWER & REGISTER HERO CARD ── */}
                <section className={styles.summaryDeck}>
                  <div className={styles.summaryDeckHeader}>
                    <span className={styles.summaryEyebrow}>
                      Expected Cash in Drawer · {displayDateText}
                    </span>
                    {isRefreshing && (
                      <span className={styles.refreshPulse} title="Syncing...">
                        <Symbol name="progress_activity" size={12} className="global-spinner" />
                      </span>
                    )}
                  </div>

                  <div className={styles.mainAmountRow}>
                    <span className={styles.mainAmountNumeral}>
                      {currencySymbol}{formatNumber(expectedDrawerCash)}
                    </span>
                    <span className={styles.countBadge}>
                      {dailyRegister?.payments.length || 0} collections · {expenses.length} expenses
                    </span>
                  </div>

                  {/* Drawer Balance Breakdown */}
                  <div className={styles.drawerSplitStrip}>
                    <div className={styles.drawerSegment}>
                      <span className={styles.dotCash} />
                      <div className={styles.drawerTextCol}>
                        <span className={styles.drawerLabel}>Cash Inflow to Drawer</span>
                        <strong className={styles.drawerValue} style={{ color: '#059669' }}>
                          +{currencySymbol}{formatNumber(drawerCashInflow)}
                        </strong>
                      </div>
                    </div>

                    <div className={styles.drawerSplitDivider} />

                    <div className={styles.drawerSegment}>
                      <span className={styles.dotTransfer} />
                      <div className={styles.drawerTextCol}>
                        <span className={styles.drawerLabel}>Petty Cash Outflow</span>
                        <strong className={styles.drawerValue} style={{ color: '#DC2626' }}>
                          −{currencySymbol}{formatNumber(drawerCashOutflow)}
                        </strong>
                      </div>
                    </div>
                  </div>
                </section>

                {/* ── PHYSICAL CASH DRAWER RECONCILIATION ── */}
                <section className={styles.drawerBalanceCard}>
                  <div className={styles.drawerBalanceHeader}>
                    <span className={styles.drawerBalanceTitle}>
                      <Symbol name="point_of_sale" size={17} />
                      <span>Physical Drawer Balancing</span>
                    </span>
                    <span
                      className={`${styles.reconcileStatusBadge} ${
                        reconcileStatus === 'balanced'
                          ? styles.statusBalanced
                          : reconcileStatus === 'surplus'
                          ? styles.statusSurplus
                          : reconcileStatus === 'shortfall'
                          ? styles.statusShortfall
                          : styles.statusAwaiting
                      }`}
                    >
                      <Symbol
                        name={
                          reconcileStatus === 'balanced'
                            ? 'check_circle'
                            : reconcileStatus === 'surplus'
                            ? 'trending_up'
                            : reconcileStatus === 'shortfall'
                            ? 'warning'
                            : 'calculate'
                        }
                        size={14}
                      />
                      <span>
                        {reconcileStatus === 'balanced'
                          ? 'Balanced'
                          : reconcileStatus === 'surplus'
                          ? `Surplus: +${currencySymbol}${formatNumber(drawerDiff)}`
                          : reconcileStatus === 'shortfall'
                          ? `Shortfall: -${currencySymbol}${formatNumber(Math.abs(drawerDiff))}`
                          : 'Awaiting count'}
                      </span>
                    </span>
                  </div>

                  <div className={styles.drawerBalanceInputRow}>
                    <div className={styles.drawerCountInputWrap}>
                      <span className={styles.currencyPrefix}>{currencySymbol}</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="Enter physical cash counted in drawer..."
                        className={styles.drawerCountInput}
                        value={physicalCount}
                        onChange={(e) => {
                          const clean = e.target.value.replace(/[^0-9.]/g, '');
                          const parts = clean.split('.');
                          const sanitized = parts[0] + (parts.length > 1 ? '.' + parts.slice(1).join('') : '');
                          setPhysicalCount(sanitized);
                        }}
                      />
                    </div>
                  </div>
                </section>
                {/* ── DAILY INFLOW CHANNELS (FILTERED BY BUSINESS MODE) ── */}
                <section className={styles.inflowsDeck}>
                  {/* Showroom RTW Sales: only if hybrid or rtw */}
                  {!isBespoke && (
                    <div className={styles.inflowChannelCard}>
                      <div className={styles.inflowCardHeader}>
                        <span className={styles.inflowCardTitle}>
                          <Symbol name="checkroom" size={16} />
                          <span>Showroom RTW Sales</span>
                        </span>
                        <span className={styles.inflowCardBadge}>
                          {dailyRegister?.inflows.showroom.orderCount || 0} sales
                        </span>
                      </div>

                      <div className={styles.inflowAmountRow}>
                        <span className={styles.inflowAmountMain}>
                          {currencySymbol}{formatNumber(dailyRegister?.inflows.showroom.total || 0)}
                        </span>
                      </div>

                      <div className={styles.inflowSplitList}>
                        <div className={styles.inflowSplitItem}>
                          <span>Cash to Drawer:</span>
                          <span className={styles.inflowSplitVal}>
                            {currencySymbol}{formatNumber(dailyRegister?.inflows.showroom.cash || 0)}
                          </span>
                        </div>
                        <div className={styles.inflowSplitItem}>
                          <span>POS / Card Terminal:</span>
                          <span className={styles.inflowSplitVal}>
                            {currencySymbol}{formatNumber(dailyRegister?.inflows.showroom.pos || 0)}
                          </span>
                        </div>
                        <div className={styles.inflowSplitItem}>
                          <span>Bank Transfer:</span>
                          <span className={styles.inflowSplitVal}>
                            {currencySymbol}{formatNumber(dailyRegister?.inflows.showroom.transfer || 0)}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Bespoke Order Deposits: only if hybrid or bespoke */}
                  {!isRtw && (
                    <div className={styles.inflowChannelCard}>
                      <div className={styles.inflowCardHeader}>
                        <span className={styles.inflowCardTitle}>
                          <Symbol name="straighten" size={16} />
                          <span>Bespoke Order Deposits</span>
                        </span>
                        <span className={styles.inflowCardBadge}>
                          {dailyRegister?.inflows.bespoke.orderCount || 0} commissions
                        </span>
                      </div>

                      <div className={styles.inflowAmountRow}>
                        <span className={styles.inflowAmountMain}>
                          {currencySymbol}{formatNumber(dailyRegister?.inflows.bespoke.total || 0)}
                        </span>
                      </div>

                      <div className={styles.inflowSplitList}>
                        <div className={styles.inflowSplitItem}>
                          <span>Cash to Drawer:</span>
                          <span className={styles.inflowSplitVal}>
                            {currencySymbol}{formatNumber(dailyRegister?.inflows.bespoke.cash || 0)}
                          </span>
                        </div>
                        <div className={styles.inflowSplitItem}>
                          <span>Bank Transfer / POS:</span>
                          <span className={styles.inflowSplitVal}>
                            {currencySymbol}{formatNumber((dailyRegister?.inflows.bespoke.transfer || 0) + (dailyRegister?.inflows.bespoke.pos || 0))}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </section>

                {/* ── COLLECTIONS & PAYMENTS LEDGER ── */}
                <section className={styles.ledgerSection}>
                  {(!dailyRegister?.payments || dailyRegister.payments.length === 0) ? (
                    <div className={styles.emptyContainer}>
                      <EmptyState
                        icon={<Symbol name="payments" size={32} />}
                        title="No Sales Logged Today"
                        description={
                          isBespoke
                            ? `No bespoke client payments were recorded for ${displayDateText}.`
                            : isRtw
                            ? `No showroom counter checkouts were recorded for ${displayDateText}.`
                            : `No showroom counter checkouts or bespoke client payments were recorded for ${displayDateText}.`
                        }
                      />
                    </div>
                  ) : (
                    <div className={styles.ledgerCard}>
                      {dailyRegister.payments.map((p) => {
                        const isPos = p.channel === 'pos_counter';
                        return (
                          <div key={p.id} className={styles.ledgerRow}>
                            <div className={styles.ledgerLeft}>
                              <div className={`${styles.expenseItemIconWrap} ${isPos ? styles.badgePos : styles.badgeBespoke}`}>
                                <Symbol name={isPos ? 'checkroom' : 'straighten'} size={17} />
                              </div>
                              <div className={styles.ledgerDetails}>
                                <span className={styles.ledgerTitle}>
                                  {p.customerName || (isPos ? 'Walk-in Customer' : 'Client Payment')}
                                </span>
                                <div className={styles.ledgerMeta}>
                                  <span className={styles.methodBadge}>
                                    {p.method === 'transfer' ? 'Transfer' : p.method === 'pos' ? 'Card/POS' : 'Cash'}
                                  </span>
                                  {isHybrid && (
                                    <>
                                      <span className={styles.metaDot}>·</span>
                                      <span className={`${styles.paymentChannelBadge} ${isPos ? styles.badgePos : styles.badgeBespoke}`}>
                                        {isPos ? 'Showroom RTW' : 'Bespoke Order'}
                                      </span>
                                    </>
                                  )}
                                  {p.referenceNote && (
                                    <>
                                      <span className={styles.metaDot}>·</span>
                                      <span className={styles.metaOrderInfo}>{p.referenceNote}</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className={styles.ledgerRight}>
                              <span className={styles.ledgerAmount} style={{ color: '#059669' }}>
                                +{currencySymbol}{formatNumber(p.amount)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )}
          </>
        )}
        </div>
      </div>

      {/* Desktop Layout (>= 1024px) — Unified Cash Book & Daily Closing Desk */}
      <div className={styles.desktopWorkspace}>
        {initialLoading ? (
          <div className={styles.desktopSkeletonWrap}>
            <div className={styles.desktopSkeletonHeader}>
              <Skeleton width={250} height={28} borderRadius={8} />
              <div style={{ display: 'flex', gap: 10 }}>
                <Skeleton width={160} height={36} borderRadius={10} />
                <Skeleton width={110} height={36} borderRadius={10} />
                <Skeleton width={125} height={36} borderRadius={10} />
              </div>
            </div>
            <div className={styles.desktopSkeletonKpis}>
              <Skeleton width="100%" height={96} borderRadius={14} />
              <Skeleton width="100%" height={96} borderRadius={14} />
              <Skeleton width="100%" height={96} borderRadius={14} />
              <Skeleton width="100%" height={96} borderRadius={14} />
            </div>
            <div className={styles.desktopSkeletonSplit}>
              <Skeleton width="100%" height={440} borderRadius={16} />
              <Skeleton width="100%" height={440} borderRadius={16} />
            </div>
          </div>
        ) : (
          <DesktopCashBookWorkspace
            date={date}
            todayStr={todayStr}
            yesterdayStr={yesterdayStr}
            displayDateText={displayDateText}
            currencySymbol={currencySymbol}
            expenses={expenses}
            dailyRegister={dailyRegister}
            orders={orders || []}
            physicalCount={physicalCount}
            onPhysicalCountChange={setPhysicalCount}
            reconcileStatus={reconcileStatus}
            drawerDiff={drawerDiff}
            drawerCashInflow={drawerCashInflow}
            drawerCashOutflow={drawerCashOutflow}
            expectedDrawerCash={expectedDrawerCash}
            totalDayExpense={totalDayExpense}
            transferExpenseTotal={transferTotal}
            workshopPresets={workshopPresets}
            isRefreshing={isRefreshing}
            onDateChange={setDate}
            onStepDate={changeDate}
            onOpenCreateExpense={handleOpenCreateModal}
            onEditExpense={handleOpenEditModal}
            onDeleteExpense={handleDeleteExpense}
            onShareSummary={handleShareSummary}
          />
        )}
      </div>

      {/* ── 6. RECORD / EDIT EXPENSE BOTTOMSHEET (Smooth & Native) ── */}
      <BottomSheet
        isOpen={expenseModalOpen}
        onClose={() => {
          setExpenseModalOpen(false);
          setEditingExpenseId(null);
        }}
        variant="panel"
        title={editingExpenseId ? 'Edit Shop Expense' : 'Record Shop Expense'}
        footer={
          <div className={styles.modalActions}>
            {editingExpenseId ? (
              <button
                type="button"
                className={styles.modalDeleteBtn}
                onClick={() => {
                  const idToDelete = editingExpenseId;
                  setExpenseModalOpen(false);
                  setEditingExpenseId(null);
                  handleDeleteExpense(idToDelete);
                }}
              >
                <Symbol name="delete" size={15} />
                <span>Delete</span>
              </button>
            ) : (
              <button
                type="button"
                className={styles.modalCancelBtn}
                onClick={() => {
                  setExpenseModalOpen(false);
                  setEditingExpenseId(null);
                }}
              >
                Cancel
              </button>
            )}

            <button
              type="submit"
              form="reconExpenseForm"
              className={styles.modalSubmitBtn}
              disabled={isSubmittingExpense || !expAmount.trim()}
            >
              {isSubmittingExpense
                ? 'Saving…'
                : editingExpenseId
                  ? 'Save Changes'
                  : 'Save Expense'}
            </button>
          </div>
        }
      >
        <form id="reconExpenseForm" onSubmit={handleRecordExpense} className={styles.modalForm}>
          {/* 1-Tap Quick Fill Presets (Create mode only) */}
          {!editingExpenseId && (
            <div className={styles.modalPresetRow}>
              <span className={styles.modalPresetLabel}>Quick presets:</span>
              <div className={styles.modalPresetChips}>
                {workshopPresets.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={styles.modalPresetChip}
                    onClick={() => {
                      setExpAmount(p.amount);
                      setExpCategory(p.category);
                      setExpDescription(p.description);
                      setExpMethod(p.method);
                    }}
                  >
                    + {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Amount Field with 1-Tap Quick Pills */}
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="expAmountInput">
              Amount Spent ({currencySymbol})
            </label>

            <div className={styles.amountInputWrap}>
              <span className={styles.currencyPrefix}>{currencySymbol}</span>
              <input
                id="expAmountInput"
                type="text"
                inputMode="decimal"
                className={styles.amountInput}
                style={{ paddingLeft: `${Math.max(38, currencySymbol.length * 13 + 18)}px` }}
                placeholder="0"
                value={expAmount}
                onChange={(e) => handleAmountChange(e.target.value)}
                required
              />
            </div>

            {/* Clean Quick Amount Pills */}
            <div className={styles.amountQuickRow}>
              <div className={styles.quickAmountPills}>
                {quickAmounts.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    className={styles.quickAmountBtn}
                    onClick={() => handleAddQuickAmount(amt)}
                  >
                    +{formatNumber(amt)}
                  </button>
                ))}
              </div>
              {expAmount && (
                <button
                  type="button"
                  className={styles.clearAmountBtn}
                  onClick={() => setExpAmount('')}
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Expense Category */}
          <div className={styles.field}>
            <label className={styles.fieldLabel}>Category</label>
            <div className={styles.categoryChips}>
              {EXPENSE_CATEGORIES.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className={`${styles.categoryChip} ${expCategory === c.key ? styles.categoryChipActive : ''}`}
                  onClick={() => setExpCategory(c.key)}
                >
                  <Symbol name={c.icon} size={15} />
                  <span>{c.shortLabel}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Payment Mode (Cash vs Bank Transfer) */}
          <div className={styles.field}>
            <label className={styles.fieldLabel}>Payment Method</label>
            <div className={styles.toggleRow}>
              <button
                type="button"
                className={`${styles.toggleBtn} ${expMethod === 'cash' ? styles.toggleBtnActive : ''}`}
                onClick={() => setExpMethod('cash')}
              >
                <Symbol name="payments" size={16} />
                <span>Cash from Drawer</span>
              </button>
              <button
                type="button"
                className={`${styles.toggleBtn} ${expMethod === 'transfer' ? styles.toggleBtnActive : ''}`}
                onClick={() => setExpMethod('transfer')}
              >
                <Symbol name="account_balance" size={16} />
                <span>Bank Transfer / POS</span>
              </button>
            </div>
          </div>

          {/* Description */}
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="expDescInput">
              Description (Optional)
            </label>
            <input
              id="expDescInput"
              type="text"
              className={styles.textInput}
              placeholder="e.g. 5 spools thread, fuel, machine needle"
              value={expDescription}
              onChange={(e) => setExpDescription(e.target.value)}
            />
          </div>

          {/* Expense Date & Order Link in Clean Row */}
          <div className={styles.metaFieldsRow}>
            <div className={styles.fieldHalf}>
              <label className={styles.fieldLabel} htmlFor="expDateField">
                Date
              </label>
              <input
                id="expDateField"
                type="date"
                className={styles.textInput}
                value={expDate}
                onChange={(e) => e.target.value && setExpDate(e.target.value)}
              />
            </div>

            {selectableOrders.length > 0 && (
              <div className={styles.fieldHalf}>
                <label className={styles.fieldLabel} htmlFor="expOrderSelect">
                  Link Order (Optional)
                </label>
                <select
                  id="expOrderSelect"
                  className={styles.selectInput}
                  value={expOrderId}
                  onChange={(e) => setExpOrderId(e.target.value)}
                >
                  <option value="">General Overhead</option>
                  {selectableOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      #{o.id.slice(0, 6).toUpperCase()} · {o.customerName || 'Customer'}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </form>
      </BottomSheet>
    </PageLayout>
  );
}