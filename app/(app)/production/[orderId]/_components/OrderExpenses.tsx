'use client';

import { useCallback } from 'react';
import ExpenseLoggerCard, { type ExpenseCategoryOption } from '@/components/finance/ExpenseLoggerCard';
import { getOrderExpenses } from '@/app/actions/expenses';
import { formatCurrency } from '@/lib/formatters';
import styles from '../page.module.css';

interface OrderExpensesProps {
  orderId: string;
  shopId: string;
  totalBill: number;
  currency?: string;
}

const ORDER_CATEGORIES: ExpenseCategoryOption[] = [
  { value: 'material', label: 'Material' },
  { value: 'outsourced', label: 'Outsourced/Embroidery' },
  { value: 'labor', label: 'Internal Labor' },
  { value: 'logistics', label: 'Delivery/Logistics' },
];

export default function OrderExpenses({ orderId, shopId, totalBill, currency }: OrderExpensesProps) {
  const loadExpenses = useCallback(() => getOrderExpenses(orderId), [orderId]);

  return (
    <ExpenseLoggerCard
      title="Cost & Profit Calculator"
      shopId={shopId}
      orderId={orderId}
      currency={currency}
      defaultCategory="material"
      categoryOptions={ORDER_CATEGORIES}
      descriptionPlaceholder="e.g. Guinea Brocade 5 yards"
      addButtonLabel="Add"
      sectionSubheading="Expense Breakdown"
      emptyText="No expenses logged for this order yet."
      successToast="Expense added"
      loadExpenses={loadExpenses}
      containerClassName={styles.card}
      titleClassName={styles.sectionTitle}
      renderHeaderBadge={(expenses) => {
        const totalExpenses = expenses.reduce((sum, exp) => sum + exp.amount, 0);
        if (totalExpenses <= 0) return null;
        const margin = totalBill > 0 ? Math.round(((totalBill - totalExpenses) / totalBill) * 100) : 0;
        return <span style={{ fontSize: '13px', fontWeight: 600 }}>Margin: {margin}%</span>;
      }}
      renderSummary={(expenses) => {
        const totalExpenses = expenses.reduce((sum, exp) => sum + exp.amount, 0);
        const profit = totalBill - totalExpenses;
        return (
          <div className={styles.payRows}>
            <div className={styles.payRow}>
              <span className={styles.payLabel}>Total Order Value</span>
              <span className={styles.payValue}>{formatCurrency(totalBill, currency)}</span>
            </div>
            <div className={styles.payRow}>
              <span className={styles.payLabel}>Total Costs Logged</span>
              <span className={styles.payValueAccent}>-{formatCurrency(totalExpenses, currency)}</span>
            </div>
            <div className={styles.payRowTotal}>
              <span>Net Profit</span>
              <span style={{ color: 'var(--sf-success-600)' }}>{formatCurrency(profit, currency)}</span>
            </div>
          </div>
        );
      }}
    />
  );
}
