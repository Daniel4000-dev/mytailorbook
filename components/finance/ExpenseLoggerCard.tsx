'use client';

import { useState, useEffect, useRef, type ReactNode } from 'react';
import Symbol from '@/components/ui/Symbol/Symbol';
import Button from '@/components/ui/Button/Button';
import Input from '@/components/ui/Input/Input';
import MoneyInput from '@/components/ui/MoneyInput/MoneyInput';
import Select from '@/components/ui/Select/Select';
import { addExpense } from '@/app/actions/expenses';
import { useToast } from '@/contexts/ToastContext';
import { enqueueOfflineMutation } from '@/lib/offline/outbox';
import { formatCurrency, formatDate } from '@/lib/formatters';
import type { Expense } from '@/lib/types';

export interface ExpenseCategoryOption {
  value: Expense['category'];
  label: string;
}

export interface ExpenseLoggerCardProps {
  title: string;
  shopId: string;
  orderId?: string;
  currency?: string;
  defaultCategory: Expense['category'];
  categoryOptions: ExpenseCategoryOption[];
  descriptionPlaceholder: string;
  addButtonLabel: string;
  addButtonFullWidth?: boolean;
  sectionSubheading?: string;
  emptyText: string;
  successToast: string;
  loadExpenses: () => Promise<Expense[]>;
  renderHeaderBadge?: (expenses: Expense[]) => ReactNode;
  renderSummary?: (expenses: Expense[]) => ReactNode;
  containerClassName?: string;
  titleClassName?: string;
}

/**
 * Single reusable expense logger card shared by Dashboard GeneralExpenses and
 * Order Detail OrderExpenses. Enforces deterministic UUIDs, double-submit guards,
 * and genuine-offline-only outbox queueing in one place.
 */
export default function ExpenseLoggerCard({
  title,
  shopId,
  orderId,
  currency,
  defaultCategory,
  categoryOptions,
  descriptionPlaceholder,
  addButtonLabel,
  addButtonFullWidth = false,
  sectionSubheading,
  emptyText,
  successToast,
  loadExpenses,
  renderHeaderBadge,
  renderSummary,
  containerClassName,
  titleClassName,
}: ExpenseLoggerCardProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  const [isAdding, setIsAdding] = useState(false);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<Expense['category']>(defaultCategory);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (isOpen && loading) {
      let active = true;
      loadExpenses()
        .then((data) => {
          if (active) {
            setExpenses(data);
            setLoading(false);
          }
        })
        .catch(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }
  }, [isOpen, loading, loadExpenses]);

  const handleAddExpense = async () => {
    if (!amount || !description || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    const expenseId = crypto.randomUUID();
    const expenseData = {
      id: expenseId,
      shopId,
      ...(orderId ? { orderId } : {}),
      amount: parseInt(amount.replace(/,/g, ''), 10) || 0,
      category,
      description,
      date: new Date().toISOString(),
    };

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        throw new Error('Offline');
      }

      const newExp = await addExpense(expenseData);
      setExpenses((prev) => [newExp, ...prev]);
      setIsAdding(false);
      setAmount('');
      setDescription('');
      showToast(successToast, 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err ?? '');
      const lower = msg.toLowerCase();
      const isOfflineErr =
        (typeof navigator !== 'undefined' && !navigator.onLine) ||
        lower === 'offline' ||
        lower.includes('failed to fetch') ||
        lower.includes('fetch failed') ||
        lower.includes('network');

      if (isOfflineErr) {
        const offlineExp: Expense = {
          ...expenseData,
          createdAt: new Date().toISOString(),
        };
        enqueueOfflineMutation('ADD_EXPENSE', { expense: expenseData });
        setExpenses((prev) => [offlineExp, ...prev]);
        setIsAdding(false);
        setAmount('');
        setDescription('');
        showToast('Expense saved on phone (will sync)', 'info');
      } else {
        showToast(msg || 'Could not save expense. Please try again.', 'error');
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <section
      className={containerClassName}
      style={
        containerClassName
          ? undefined
          : {
              background: 'var(--sf-bg-surface)',
              padding: '16px',
              borderRadius: '12px',
              border: '1px solid var(--sf-border-light)',
              marginBottom: '16px',
            }
      }
    >
      <div
        onClick={() => setIsOpen(!isOpen)}
        style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
      >
        <h3 className={titleClassName} style={{ margin: 0, fontSize: titleClassName ? undefined : '16px', fontWeight: titleClassName ? undefined : 600 }}>
          {title}
        </h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--sf-text-secondary)' }}>
          {renderHeaderBadge ? renderHeaderBadge(expenses) : null}
          <Symbol name={isOpen ? 'expand_less' : 'expand_more'} size={20} />
        </div>
      </div>

      {isOpen && (
        <div style={{ marginTop: '16px' }}>
          {renderSummary ? renderSummary(expenses) : null}

          <div style={{ marginTop: renderSummary ? '24px' : undefined }}>
            {sectionSubheading ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h4 style={{ fontSize: '14px', fontWeight: 600, color: 'var(--sf-text-primary)', margin: 0 }}>
                  {sectionSubheading}
                </h4>
                {!isAdding && (
                  <Button
                    variant="secondary"
                    onClick={() => setIsAdding(true)}
                    style={{ padding: '4px 8px', fontSize: '12px', minHeight: 'auto' }}
                  >
                    <Symbol name="add" size={16} /> {addButtonLabel}
                  </Button>
                )}
              </div>
            ) : (
              !isAdding && (
                <Button
                  variant="secondary"
                  onClick={() => setIsAdding(true)}
                  style={{ marginBottom: '16px', width: addButtonFullWidth ? '100%' : undefined }}
                >
                  <Symbol name="add" size={16} /> {addButtonLabel}
                </Button>
              )
            )}

            {isAdding && (
              <div
                style={{
                  background: 'var(--sf-bg-surface-elevated)',
                  padding: '12px',
                  borderRadius: '8px',
                  marginBottom: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                <Input
                  label="Description"
                  placeholder={descriptionPlaceholder}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
                <div style={{ display: 'flex', gap: '8px' }}>
                  <div style={{ flex: 1 }}>
                    <MoneyInput label="Amount" value={amount} onChange={setAmount} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <Select
                      label="Category"
                      options={categoryOptions}
                      value={category}
                      onChange={(e) => setCategory(e.target.value as Expense['category'])}
                    />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                  <Button variant="ghost" onClick={() => setIsAdding(false)}>
                    Cancel
                  </Button>
                  <Button variant="primary" onClick={handleAddExpense} loading={submitting}>
                    Save
                  </Button>
                </div>
              </div>
            )}

            {loading ? (
              <p style={{ fontSize: '13px', color: 'var(--sf-text-tertiary)', textAlign: 'center', padding: '16px 0' }}>
                Loading expenses...
              </p>
            ) : expenses.length === 0 ? (
              <p style={{ fontSize: '13px', color: 'var(--sf-text-tertiary)', textAlign: 'center', padding: '16px 0' }}>
                {emptyText}
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {expenses.map((exp) => (
                  <div
                    key={exp.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 0',
                      borderBottom: '1px solid var(--sf-border-light)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--sf-text-primary)' }}>
                        {exp.description}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--sf-text-tertiary)', textTransform: 'capitalize' }}>
                        {exp.category} · {formatDate(exp.date)}
                      </div>
                    </div>
                    <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--sf-text-primary)' }}>
                      {formatCurrency(exp.amount, currency)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

