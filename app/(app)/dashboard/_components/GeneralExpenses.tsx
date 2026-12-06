'use client';

import { useCallback } from 'react';
import ExpenseLoggerCard, { type ExpenseCategoryOption } from '@/components/finance/ExpenseLoggerCard';
import { createClient } from '@/lib/supabase/client';
import type { Expense } from '@/lib/types';

interface GeneralExpensesProps {
  shopId: string;
  currency?: string;
}

const GENERAL_CATEGORIES: ExpenseCategoryOption[] = [
  { value: 'general', label: 'Fuel / Power / Rent' },
  { value: 'material', label: 'Bulk Materials' },
  { value: 'labor', label: 'Staff Welfare / Misc' },
  { value: 'outsourced', label: 'Outsourced Services' },
  { value: 'logistics', label: 'General Logistics' },
];

export default function GeneralExpenses({ shopId, currency }: GeneralExpensesProps) {
  const loadExpenses = useCallback(async (): Promise<Expense[]> => {
    const supabase = createClient();
    const { data } = await supabase
      .from('expenses')
      .select('*')
      .eq('shop_id', shopId)
      .is('order_id', null)
      .order('date', { ascending: false })
      .limit(20);

    if (!data) return [];
    return data.map((d) => ({
      id: d.id,
      shopId: d.shop_id,
      orderId: d.order_id,
      amount: d.amount,
      category: d.category,
      description: d.description,
      date: d.date,
      createdAt: d.created_at,
    }));
  }, [shopId]);

  return (
    <ExpenseLoggerCard
      title="Log General Shop Expenses"
      shopId={shopId}
      currency={currency}
      defaultCategory="general"
      categoryOptions={GENERAL_CATEGORIES}
      descriptionPlaceholder="e.g. 10 Liters Fuel"
      addButtonLabel="Log Fuel, Rent, or Bulk Materials"
      addButtonFullWidth
      emptyText="No general expenses logged recently."
      successToast="General expense logged"
      loadExpenses={loadExpenses}
    />
  );
}
