'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAssistant } from '@/contexts/AssistantContext';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useToast } from '@/contexts/ToastContext';
import BottomSheet from '@/components/ui/BottomSheet/BottomSheet';
import Symbol from '@/components/ui/Symbol/Symbol';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import { planWorkshopAssistantCommandAction } from '@/app/actions/workshopAssistant';
import { addPayment } from '@/app/actions/order_payments';
import { createCalendarEvent } from '@/app/actions/calendar';
import type {
  AssistantPlanResult,
  AssistantShopSnapshot,
  ProposedAssistantAction,
} from '@/lib/ai/workshopAssistant';
import { formatCurrency, getShopCurrency } from '@/lib/formatters';
import { ROUTES } from '@/lib/routes';
import styles from './WorkshopAssistantDrawer.module.css';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text?: string;
  plan?: AssistantPlanResult;
  actionState?: 'pending' | 'executing' | 'done' | 'cancelled';
  actionResultText?: string;
}

const STARTER_PROMPTS = [
  'Who owes me money right now?',
  'What orders are due this week?',
  'Log a payment for a client',
  'Create a new bespoke order',
];

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export default function WorkshopAssistantDrawer({
  forceEnabled = false,
}: {
  /** Test-only override so integration tests can mount the drawer while the production feature flag stays false. */
  forceEnabled?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const {
    currentShop,
    customers,
    orders,
    inventory,
    addOrder,
    addCustomer,
    updateOrderStatus,
    updateInventoryItem,
    refreshShop,
  } = useData();
  const { showToast } = useToast();
  const { isOpen, closeAssistant, pendingPrompt, clearPendingPrompt } = useAssistant();

  const [input, setInput] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);

  const currency = getShopCurrency(currentShop);

  // Auto-detect active customer or order from current route
  const activeContext = useMemo(() => {
    const prodMatch = pathname?.match(/^\/production\/([^/?#]+)/);
    if (prodMatch) {
      const slugOrId = prodMatch[1];
      const match = orders.find((o) => o.id === slugOrId || slugOrId.endsWith(o.id));
      if (match) {
        return {
          label: `Order: ${match.customerName || 'Client'} — ${match.styleName || match.orderDetails}`,
          activeOrderId: match.id,
          activeCustomerId: match.customerId,
        };
      }
    }
    const custMatch = pathname?.match(/^\/customers\/([^/?#]+)/);
    if (custMatch) {
      const slugOrId = custMatch[1];
      const match = customers.find((c) => c.id === slugOrId || slugOrId.endsWith(c.id));
      if (match) {
        return {
          label: `Client: ${match.fullName}`,
          activeCustomerId: match.id,
        };
      }
    }
    return { label: currentShop?.name || 'Workshop Context' };
  }, [pathname, orders, customers, currentShop?.name]);

  const buildSnapshot = (): AssistantShopSnapshot => {
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const weekday = now.toLocaleDateString('en-US', { weekday: 'long' });

    return {
      shopName: currentShop?.name || 'My Workshop',
      currency,
      todayIso,
      weekday,
      activeCustomerId: activeContext.activeCustomerId,
      activeOrderId: activeContext.activeOrderId,
      customers: customers.slice(0, 80).map((c) => ({
        id: c.id,
        fullName: c.fullName,
        whatsappNumber: c.whatsappNumber,
        gender: c.gender,
        measurementsSummary: c.measurements
          ? Object.entries(c.measurements)
              .filter(([, v]) => v !== undefined && v !== null && v !== '')
              .slice(0, 8)
              .map(([k, v]) => `${k}:${v}`)
              .join(', ')
          : undefined,
      })),
      orders: orders
        .filter((o) => !o.isInternalBatch)
        .slice(0, 80)
        .map((o) => ({
          id: o.id,
          customerId: o.customerId,
          customerName: o.customerName || 'Client',
          styleName: o.styleName,
          orderDetails: o.orderDetails,
          status: o.status,
          totalBill: o.totalBill,
          depositPaid: o.depositPaid,
          dueDate: o.dueDate,
        })),
      inventory: (inventory || []).slice(0, 60).map((i) => ({
        id: i.id,
        itemName: i.itemName,
        quantity: i.quantity,
        unit: i.unit,
        lowStockThreshold: i.lowStockThreshold,
      })),
    };
  };

  const handleSubmitCommand = async (rawCommand: string) => {
    const trimmed = rawCommand.trim();
    if (!trimmed || loading) return;

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    setTurns((prev) => [...prev, userTurn]);
    setInput('');
    setLoading(true);

    try {
      const res = await planWorkshopAssistantCommandAction(trimmed, buildSnapshot());
      if (res.error || !res.data) {
        setTurns((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'error',
            text: res.error || 'Could not understand that command. Try rephrasing it.',
          },
        ]);
      } else {
        const plan = res.data;
        setTurns((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            plan,
            actionState: plan.kind === 'propose_action' ? 'pending' : undefined,
          },
        ]);
      }
    } catch (err) {
      setTurns((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'error',
          text: err instanceof Error ? err.message : 'Assistant request failed.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && pendingPrompt) {
      const p = pendingPrompt;
      clearPendingPrompt();
      void handleSubmitCommand(p);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, pendingPrompt]);

  useEffect(() => {
    if (threadEndRef.current && typeof threadEndRef.current.scrollIntoView === 'function') {
      threadEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [turns, loading]);

  const handleToggleVoice = () => {
    if (typeof window === 'undefined') return;
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const SpeechCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;

    if (!SpeechCtor) {
      showToast('Voice input is not supported in this browser. Type your command instead.', 'info');
      return;
    }

    try {
      const rec = new SpeechCtor();
      rec.lang = 'en-NG';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput(transcript);
        }
      };
      rec.onerror = () => {
        setIsListening(false);
      };
      rec.onend = () => {
        setIsListening(false);
      };
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleExecuteAction = async (turnId: string, action: ProposedAssistantAction) => {
    setTurns((prev) =>
      prev.map((t) => (t.id === turnId ? { ...t, actionState: 'executing' } : t))
    );

    try {
      let resultSummary = 'Completed.';

      if (action.type === 'record_payment') {
        const txId =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `ai-${Date.now()}`;
        const res = await addPayment(
          action.orderId,
          action.amount,
          action.method,
          action.note || 'Logged via Workshop Assistant',
          txId
        );
        if (res.error) throw new Error(res.error);
        refreshShop();
        resultSummary = `Logged ${formatCurrency(action.amount, currency)} on ${action.customerName}'s ${action.garment}.`;
      } else if (action.type === 'create_order') {
        let customerId = action.customerId;
        if (!customerId) {
          const created = await addCustomer({
            fullName: action.customerName,
            whatsappNumber: '',
            gender: 'male',
          });
          customerId = created.id;
        }
        await addOrder({
          customerId,
          customerName: action.customerName,
          styleName: action.styleName,
          orderDetails: action.orderDetails,
          totalBill: action.totalBill,
          depositPaid: action.depositPaid,
          status: 'Documented',
          priority: action.priority,
          dueDate: action.dueDate,
          statusHistory: [],
        });
        resultSummary = `Created ${action.styleName} order for ${action.customerName}.`;
      } else if (action.type === 'update_order_status') {
        await updateOrderStatus(
          action.orderId,
          action.toStatus,
          user?.uid || 'owner',
          user?.name || 'Owner'
        );
        resultSummary = `Moved ${action.customerName}'s ${action.garment} to ${action.toStatus}.`;
      } else if (action.type === 'book_fitting') {
        if (!currentShop?.id) throw new Error('No active workshop selected.');
        const res = await createCalendarEvent({
          shopId: currentShop.id,
          title: action.title,
          type: 'fitting',
          date: action.date,
          startTime: action.time,
          relatedOrderId: action.orderId,
          relatedCustomerId: action.customerId,
          status: 'pending',
        });
        if (!res.success) throw new Error(res.error || 'Could not book fitting.');
        resultSummary = `Booked "${action.title}" for ${action.date}${action.time ? ` at ${action.time}` : ''}.`;
      } else if (action.type === 'adjust_inventory') {
        await updateInventoryItem(action.inventoryId, { quantity: action.newQty });
        resultSummary = `Updated ${action.itemName} to ${action.newQty} ${action.unit}.`;
      }

      setTurns((prev) =>
        prev.map((t) =>
          t.id === turnId
            ? { ...t, actionState: 'done', actionResultText: resultSummary }
            : t
        )
      );
      showToast(resultSummary, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Action failed.';
      setTurns((prev) =>
        prev.map((t) => (t.id === turnId ? { ...t, actionState: 'pending' } : t))
      );
      showToast(msg, 'error');
    }
  };

  const handleCancelAction = (turnId: string) => {
    setTurns((prev) =>
      prev.map((t) => (t.id === turnId ? { ...t, actionState: 'cancelled' } : t))
    );
  };

  if (!FEATURE_FLAGS.aiWorkshopAssistant && !forceEnabled) {
    return null;
  }

  const renderActionRows = (action: ProposedAssistantAction) => {
    if (action.type === 'record_payment') {
      return (
        <>
          <div className={styles.actionRow}>
            <span className={styles.actionRowKey}>Client &amp; Garment</span>
            <span className={styles.actionRowVal}>
              {action.customerName} · {action.garment}
            </span>
          </div>
          <div className={styles.actionRow}>
            <span className={styles.actionRowKey}>Payment Amount</span>
            <span className={styles.actionRowVal}>
              {formatCurrency(action.amount, currency)} ({action.method})
            </span>
          </div>
          <div className={styles.actionRow}>
            <span className={styles.actionRowKey}>Balance Change</span>
            <span className={styles.actionRowVal}>
              {formatCurrency(action.currentBalance, currency)} -&gt;{' '}
              {formatCurrency(action.newBalance, currency)}
            </span>
          </div>
        </>
      );
    }

    if (action.type === 'create_order') {
      return (
        <>
          <div className={styles.actionRow}>
            <span className={styles.actionRowKey}>Client</span>
            <span className={styles.actionRowVal}>
              {action.customerName} {action.isNewCustomer ? '(New)' : '(Existing)'}
            </span>
          </div>
          <div className={styles.actionRow}>
            <span className={styles.actionRowKey}>Style</span>
            <span className={styles.actionRowVal}>{action.styleName}</span>
          </div>
          <div className={styles.actionRow}>
            <span className={styles.actionRowKey}>Total / Deposit</span>
            <span className={styles.actionRowVal}>
              {formatCurrency(action.totalBill, currency)} ·{' '}
              {formatCurrency(action.depositPaid, currency)} paid
            </span>
          </div>
          {action.dueDate && (
            <div className={styles.actionRow}>
              <span className={styles.actionRowKey}>Due Date</span>
              <span className={styles.actionRowVal}>{action.dueDate}</span>
            </div>
          )}
        </>
      );
    }

    if (action.type === 'update_order_status') {
      return (
        <>
          <div className={styles.actionRow}>
            <span className={styles.actionRowKey}>Order</span>
            <span className={styles.actionRowVal}>
              {action.customerName} · {action.garment}
            </span>
          </div>
          <div className={styles.actionRow}>
            <span className={styles.actionRowKey}>Stage Move</span>
            <span className={styles.actionRowVal}>
              {action.fromStatus} -&gt; {action.toStatus}
            </span>
          </div>
        </>
      );
    }

    if (action.type === 'book_fitting') {
      return (
        <>
          <div className={styles.actionRow}>
            <span className={styles.actionRowKey}>Appointment</span>
            <span className={styles.actionRowVal}>{action.title}</span>
          </div>
          <div className={styles.actionRow}>
            <span className={styles.actionRowKey}>When</span>
            <span className={styles.actionRowVal}>
              {action.date} {action.time ? `· ${action.time}` : ''}
            </span>
          </div>
        </>
      );
    }

    return (
      <>
        <div className={styles.actionRow}>
          <span className={styles.actionRowKey}>Material</span>
          <span className={styles.actionRowVal}>{action.itemName}</span>
        </div>
        <div className={styles.actionRow}>
          <span className={styles.actionRowKey}>Stock Change</span>
          <span className={styles.actionRowVal}>
            {action.currentQty} -&gt; {action.newQty} {action.unit}
          </span>
        </div>
      </>
    );
  };

  const getActionMeta = (type: ProposedAssistantAction['type']) => {
    switch (type) {
      case 'record_payment':
        return { label: 'Record Payment', icon: 'payments' };
      case 'create_order':
        return { label: 'Create Order', icon: 'add' };
      case 'update_order_status':
        return { label: 'Update Stage', icon: 'content_cut' };
      case 'book_fitting':
        return { label: 'Book Fitting', icon: 'calendar_today' };
      case 'adjust_inventory':
        return { label: 'Adjust Stock', icon: 'inventory_2' };
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={closeAssistant}
      title="Workshop Assistant"
      variant="panel"
    >
      <div className={styles.drawerContainer} data-testid="workshop-assistant-drawer">
        {/* Page-Aware Context Strip */}
        <div className={styles.contextBar}>
          <div className={styles.contextLeft}>
            <span className={styles.contextDot} />
            <span>{activeContext.label}</span>
          </div>
          {turns.length > 0 && (
            <button
              type="button"
              className={styles.clearBtn}
              onClick={() => setTurns([])}
            >
              Clear
            </button>
          )}
        </div>

        {/* Conversation & Action Thread */}
        <div className={styles.thread}>
          {turns.length === 0 ? (
            <div className={styles.emptyHero}>
              <h3 className={styles.emptyTitle}>Tell me what to handle for you</h3>
              <p className={styles.emptyDesc}>
                Speak or type in plain English. I will prepare the exact order, payment, stage update, or fitting for your 1-tap confirmation.
              </p>
              <div className={styles.starterGrid}>
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className={styles.starterChip}
                    onClick={() => void handleSubmitCommand(prompt)}
                  >
                    <span>{prompt}</span>
                    <Symbol name="chevron_right" size={16} className={styles.starterChipIcon} />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            turns.map((turn) => {
              if (turn.role === 'user') {
                return (
                  <div key={turn.id} className={styles.userBubble}>
                    {turn.text}
                  </div>
                );
              }
              if (turn.role === 'error') {
                return (
                  <div key={turn.id} className={styles.errorBox} role="alert">
                    {turn.text}
                  </div>
                );
              }
              const plan = turn.plan;
              if (!plan) return null;

              if (plan.kind === 'propose_action') {
                const meta = getActionMeta(plan.action.type);
                const isDone = turn.actionState === 'done';
                const isCancelled = turn.actionState === 'cancelled';
                const isExecuting = turn.actionState === 'executing';

                return (
                  <div key={turn.id} className={styles.assistantBlock}>
                    <p className={styles.assistantText}>{plan.message}</p>
                    <div
                      className={`${styles.actionCard} ${isDone ? styles.actionCardDone : ''}`}
                      data-testid="assistant-action-card"
                    >
                      <div className={styles.actionHeader}>
                        <span className={styles.actionTypeBadge}>
                          <Symbol name={meta.icon} size={15} />
                          <span>{meta.label}</span>
                        </span>
                      </div>

                      <div className={styles.actionRows}>{renderActionRows(plan.action)}</div>

                      {isDone ? (
                        <div className={styles.doneBadge}>
                          <Symbol name="check_circle" size={16} />
                          <span>{turn.actionResultText || 'Executed cleanly'}</span>
                        </div>
                      ) : isCancelled ? (
                        <span className={styles.answerItemSub}>Cancelled — nothing was changed.</span>
                      ) : (
                        <div className={styles.actionButtons}>
                          <button
                            type="button"
                            className={styles.cancelBtn}
                            disabled={isExecuting}
                            onClick={() => handleCancelAction(turn.id)}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className={styles.confirmBtn}
                            disabled={isExecuting}
                            onClick={() => void handleExecuteAction(turn.id, plan.action)}
                          >
                            <Symbol name="check_circle" size={15} />
                            <span>{isExecuting ? 'Running...' : 'Confirm & Execute'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              if (plan.kind === 'clarify') {
                return (
                  <div key={turn.id} className={styles.assistantBlock}>
                    <p className={styles.assistantText}>{plan.message}</p>
                    <div className={styles.choiceList}>
                      {plan.choices.map((ch, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className={styles.choiceBtn}
                          onClick={() => void handleSubmitCommand(ch.followUpCommand)}
                        >
                          <div className={styles.answerItemLeft}>
                            <span className={styles.answerItemLabel}>{ch.label}</span>
                            {ch.sublabel && (
                              <span className={styles.answerItemSub}>{ch.sublabel}</span>
                            )}
                          </div>
                          <Symbol name="chevron_right" size={16} />
                        </button>
                      ))}
                    </div>
                  </div>
                );
              }

              return (
                <div key={turn.id} className={styles.assistantBlock}>
                  <p className={styles.assistantText}>{plan.message}</p>
                  {plan.items && plan.items.length > 0 && (
                    <div className={styles.answerList}>
                      {plan.items.map((item, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className={styles.answerItem}
                          onClick={() => {
                            if (item.href) {
                              closeAssistant();
                              router.push(item.href);
                            } else {
                              closeAssistant();
                              router.push(ROUTES.production);
                            }
                          }}
                        >
                          <div className={styles.answerItemLeft}>
                            <span className={styles.answerItemLabel}>{item.label}</span>
                            {item.sublabel && (
                              <span className={styles.answerItemSub}>{item.sublabel}</span>
                            )}
                          </div>
                          {item.value && <span className={styles.answerItemVal}>{item.value}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {loading && (
            <div className={styles.thinkingRow}>
              <Symbol name="sync" size={15} />
              <span>Checking workshop records...</span>
            </div>
          )}
          <div ref={threadEndRef} />
        </div>

        {/* Bottom Voice + Text Input Dock */}
        <form
          className={styles.inputDock}
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmitCommand(input);
          }}
        >
          <button
            type="button"
            className={`${styles.micBtn} ${isListening ? styles.micBtnListening : ''}`}
            onClick={handleToggleVoice}
            aria-label={isListening ? 'Stop voice capture' : 'Speak command'}
            title={isListening ? 'Stop listening' : 'Speak command'}
          >
            <Symbol name="mic" size={18} />
          </button>
          <input
            type="text"
            className={styles.commandInput}
            placeholder={
              isListening
                ? 'Listening...'
                : 'e.g. Log 25k transfer from Emeka...'
            }
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={loading}
            aria-label="Workshop assistant command"
          />
          <button
            type="submit"
            className={styles.sendBtn}
            disabled={loading || !input.trim()}
            aria-label="Send command"
          >
            <Symbol name="chevron_right" size={18} />
          </button>
        </form>
      </div>
    </BottomSheet>
  );
}
