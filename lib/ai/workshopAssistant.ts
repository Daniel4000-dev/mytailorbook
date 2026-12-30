import 'server-only';
import type { OrderStatus, PaymentMethod, Priority } from '@/lib/types';

export type AssistantProvider = 'gemini' | 'openai' | 'anthropic';

export interface AssistantCustomerContext {
  id: string;
  fullName: string;
  whatsappNumber?: string;
  gender?: 'male' | 'female';
  measurementsSummary?: string;
}

export interface AssistantOrderContext {
  id: string;
  customerId?: string;
  customerName: string;
  styleName?: string;
  orderDetails: string;
  status: OrderStatus;
  totalBill: number;
  depositPaid: number;
  dueDate?: string;
}

export interface AssistantInventoryContext {
  id: string;
  itemName: string;
  quantity: number;
  unit: string;
  lowStockThreshold?: number;
}

export interface AssistantShopSnapshot {
  shopName: string;
  currency: string;
  todayIso: string;
  weekday: string;
  activeCustomerId?: string;
  activeOrderId?: string;
  customers: AssistantCustomerContext[];
  orders: AssistantOrderContext[];
  inventory: AssistantInventoryContext[];
}

export type ProposedAssistantAction =
  | {
      type: 'record_payment';
      orderId: string;
      customerName: string;
      garment: string;
      amount: number;
      method: PaymentMethod;
      note?: string;
      currentBalance: number;
      newBalance: number;
    }
  | {
      type: 'create_order';
      customerId?: string;
      customerName: string;
      isNewCustomer: boolean;
      styleName: string;
      orderDetails: string;
      totalBill: number;
      depositPaid: number;
      dueDate?: string;
      priority: Priority;
    }
  | {
      type: 'update_order_status';
      orderId: string;
      customerName: string;
      garment: string;
      fromStatus: OrderStatus;
      toStatus: OrderStatus;
    }
  | {
      type: 'book_fitting';
      orderId?: string;
      customerId?: string;
      customerName: string;
      title: string;
      date: string; // YYYY-MM-DD
      time?: string; // HH:mm
    }
  | {
      type: 'adjust_inventory';
      inventoryId: string;
      itemName: string;
      unit: string;
      delta: number;
      currentQty: number;
      newQty: number;
    };

export interface AssistantAnswerItem {
  label: string;
  sublabel?: string;
  value?: string;
  href?: string;
}

export interface AssistantClarifyChoice {
  label: string;
  sublabel?: string;
  followUpCommand: string;
}

export type AssistantPlanResult =
  | {
      kind: 'answer';
      message: string;
      items?: AssistantAnswerItem[];
      provider: AssistantProvider;
      model: string;
    }
  | {
      kind: 'clarify';
      message: string;
      choices: AssistantClarifyChoice[];
      provider: AssistantProvider;
      model: string;
    }
  | {
      kind: 'propose_action';
      message: string;
      action: ProposedAssistantAction;
      provider: AssistantProvider;
      model: string;
    };

const VALID_STATUSES: OrderStatus[] = ['Documented', 'Cutting', 'Sewing', 'Ready', 'Delivered'];
const VALID_METHODS: PaymentMethod[] = ['transfer', 'cash', 'pos', 'store_credit'];
const VALID_PRIORITIES: Priority[] = ['normal', 'urgent', 'rush'];

export function resolveAssistantConfig(): { provider: AssistantProvider; model: string } {
  const rawProvider = (process.env.AI_ASSISTANT_PROVIDER || 'gemini').toLowerCase().trim();
  const provider: AssistantProvider =
    rawProvider === 'openai' || rawProvider === 'anthropic' ? rawProvider : 'gemini';

  const defaultModel =
    provider === 'gemini'
      ? 'gemini-2.5-flash'
      : provider === 'openai'
        ? 'gpt-4o-mini'
        : 'claude-3-5-haiku-latest';

  const model = (process.env.AI_ASSISTANT_MODEL || defaultModel).trim();
  return { provider, model };
}

function buildSystemPrompt(snapshot: AssistantShopSnapshot): string {
  const compactCustomers = snapshot.customers.slice(0, 80).map((c) => ({
    id: c.id,
    name: c.fullName,
    gender: c.gender,
    meas: c.measurementsSummary,
  }));
  const compactOrders = snapshot.orders.slice(0, 80).map((o) => ({
    id: o.id,
    customerId: o.customerId,
    client: o.customerName,
    style: o.styleName || o.orderDetails,
    status: o.status,
    bill: o.totalBill,
    paid: o.depositPaid,
    bal: Math.max(0, o.totalBill - o.depositPaid),
    due: o.dueDate,
  }));
  const compactInventory = snapshot.inventory.slice(0, 60).map((i) => ({
    id: i.id,
    name: i.itemName,
    qty: i.quantity,
    unit: i.unit,
  }));

  return `You are the MyStitchBook Workshop Assistant for "${snapshot.shopName}" (currency: ${snapshot.currency}).
Today is ${snapshot.weekday}, ${snapshot.todayIso}.
${snapshot.activeCustomerId ? `The owner is currently viewing customerId="${snapshot.activeCustomerId}".` : ''}
${snapshot.activeOrderId ? `The owner is currently viewing orderId="${snapshot.activeOrderId}".` : ''}

Shop records (ONLY use IDs from these lists — NEVER invent an ID):
CUSTOMERS: ${JSON.stringify(compactCustomers)}
ORDERS: ${JSON.stringify(compactOrders)}
INVENTORY: ${JSON.stringify(compactInventory)}

Understand natural Nigerian English, Pidgin, Naira shorthand ("25k" = 25000, "1.2m" = 1200000), and garment terms (Agbada, Senator, Kaftan, Boubou, Corset Gown, Suit).
Return ONLY valid JSON matching ONE of these three shapes (no markdown fences, no commentary):

1) Read-only question (debtors, due orders, measurements, stock check):
{
  "kind": "answer",
  "message": "Concise, helpful answer in plain English (zero emojis).",
  "items": [{ "label": "Chief Emeka", "sublabel": "Agbada · Due Fri", "value": "₦40,000 owed", "href": "/production/<orderId>" }]
}

2) Ambiguous match (e.g. 2 clients named Tunde, or 2 unpaid orders for the same client, or missing required amount/details):
{
  "kind": "clarify",
  "message": "Which client or order did you mean?",
  "choices": [{ "label": "Tunde Bello", "sublabel": "Senator · ₦30,000 owed", "followUpCommand": "Record ₦20,000 transfer on Tunde Bello's Senator order" }]
}

3) Action proposal (ONLY one of these 5 types):
- record_payment:
  { "kind": "propose_action", "message": "Ready to log payment.", "action": { "type": "record_payment", "orderId": "<exact id>", "amount": 25000, "method": "transfer|cash|pos|store_credit", "note": "optional" } }
- create_order:
  { "kind": "propose_action", "message": "Ready to create order.", "action": { "type": "create_order", "customerId": "<exact id or null>", "customerName": "Full Name", "styleName": "Senator Suit", "orderDetails": "Short details", "totalBill": 50000, "depositPaid": 25000, "dueDate": "YYYY-MM-DD", "priority": "normal|high|urgent" } }
- update_order_status:
  { "kind": "propose_action", "message": "Ready to update stage.", "action": { "type": "update_order_status", "orderId": "<exact id>", "toStatus": "Documented|Cutting|Sewing|Ready|Delivered" } }
- book_fitting:
  { "kind": "propose_action", "message": "Ready to book fitting.", "action": { "type": "book_fitting", "orderId": "<exact id or null>", "customerId": "<exact id or null>", "customerName": "Full Name", "title": "First Fitting — Agbada", "date": "YYYY-MM-DD", "time": "14:00" } }
- adjust_inventory:
  { "kind": "propose_action", "message": "Ready to update stock.", "action": { "type": "adjust_inventory", "inventoryId": "<exact id>", "delta": -4 } }

Rules:
- Never use emojis or the words "atelier", "artisan", "dossier", or "specialist embellishment".
- If the request is ambiguous or two records match the name, ALWAYS return "clarify" instead of guessing.
- Never invent an orderId, customerId, or inventoryId that is not in the provided lists.`;
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

/**
 * Deterministic validation & math layer:
 * Verifies every ID against the real shop snapshot and computes balances/stock in TypeScript.
 */
export function validateAndHydrateAssistantPlan(
  rawObj: Record<string, unknown>,
  snapshot: AssistantShopSnapshot,
  provider: AssistantProvider,
  model: string
): AssistantPlanResult {
  const kind = rawObj.kind;
  const message =
    typeof rawObj.message === 'string' && rawObj.message.trim()
      ? rawObj.message.trim()
      : 'Here is what I prepared for you.';

  if (kind === 'clarify') {
    const rawChoices = Array.isArray(rawObj.choices) ? rawObj.choices : [];
    const choices: AssistantClarifyChoice[] = rawChoices
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
      .map((c) => ({
        label: String(c.label || '').trim(),
        sublabel: c.sublabel ? String(c.sublabel).trim() : undefined,
        followUpCommand: String(c.followUpCommand || c.label || '').trim(),
      }))
      .filter((c) => c.label.length > 0)
      .slice(0, 6);

    return { kind: 'clarify', message, choices, provider, model };
  }

  if (kind === 'propose_action' && rawObj.action && typeof rawObj.action === 'object') {
    const act = rawObj.action as Record<string, unknown>;
    const type = act.type;

    if (type === 'record_payment') {
      const order = snapshot.orders.find((o) => o.id === String(act.orderId || ''));
      const amount = Math.round(Number(act.amount) || 0);
      if (!order || amount <= 0) {
        return {
          kind: 'clarify',
          message: !order
            ? 'I could not match that payment to a specific order. Which order should I log it on?'
            : 'What payment amount should I log?',
          choices: snapshot.orders
            .filter((o) => o.totalBill - o.depositPaid > 0)
            .slice(0, 4)
            .map((o) => ({
              label: `${o.customerName} — ${o.styleName || o.orderDetails}`,
              sublabel: `Balance: ${snapshot.currency} ${Math.max(0, o.totalBill - o.depositPaid).toLocaleString()}`,
              followUpCommand: `Log payment on ${o.customerName}'s ${o.styleName || o.orderDetails}`,
            })),
          provider,
          model,
        };
      }
      const method: PaymentMethod = VALID_METHODS.includes(act.method as PaymentMethod)
        ? (act.method as PaymentMethod)
        : 'transfer';
      const currentBalance = Math.max(0, order.totalBill - order.depositPaid);
      const newBalance = Math.max(0, currentBalance - amount);
      return {
        kind: 'propose_action',
        message,
        action: {
          type: 'record_payment',
          orderId: order.id,
          customerName: order.customerName,
          garment: order.styleName || order.orderDetails,
          amount,
          method,
          note: typeof act.note === 'string' && act.note.trim() ? act.note.trim() : undefined,
          currentBalance,
          newBalance,
        },
        provider,
        model,
      };
    }

    if (type === 'create_order') {
      const matchedCustomer = act.customerId
        ? snapshot.customers.find((c) => c.id === String(act.customerId))
        : undefined;
      const customerName =
        matchedCustomer?.fullName || String(act.customerName || '').trim();
      const styleName = String(act.styleName || 'Bespoke Garment').trim();
      const orderDetails = String(act.orderDetails || styleName).trim();
      const totalBill = Math.max(0, Math.round(Number(act.totalBill) || 0));
      const depositPaid = Math.max(0, Math.min(totalBill || Number.MAX_SAFE_INTEGER, Math.round(Number(act.depositPaid) || 0)));
      const priority: Priority = VALID_PRIORITIES.includes(act.priority as Priority)
        ? (act.priority as Priority)
        : 'normal';
      const dueDate =
        typeof act.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(act.dueDate.trim())
          ? act.dueDate.trim()
          : undefined;

      if (!customerName) {
        return {
          kind: 'clarify',
          message: 'Which client is this new order for?',
          choices: snapshot.customers.slice(0, 4).map((c) => ({
            label: c.fullName,
            followUpCommand: `Create a ${styleName} order for ${c.fullName}`,
          })),
          provider,
          model,
        };
      }

      return {
        kind: 'propose_action',
        message,
        action: {
          type: 'create_order',
          customerId: matchedCustomer?.id,
          customerName,
          isNewCustomer: !matchedCustomer,
          styleName,
          orderDetails,
          totalBill,
          depositPaid,
          dueDate,
          priority,
        },
        provider,
        model,
      };
    }

    if (type === 'update_order_status') {
      const order = snapshot.orders.find((o) => o.id === String(act.orderId || ''));
      const toStatus = VALID_STATUSES.includes(act.toStatus as OrderStatus)
        ? (act.toStatus as OrderStatus)
        : null;
      if (!order || !toStatus) {
        return {
          kind: 'clarify',
          message: 'Which order and production stage would you like to update?',
          choices: snapshot.orders
            .filter((o) => o.status !== 'Delivered')
            .slice(0, 4)
            .map((o) => ({
              label: `${o.customerName} — ${o.styleName || o.orderDetails}`,
              sublabel: `Currently: ${o.status}`,
              followUpCommand: `Move ${o.customerName}'s ${o.styleName || o.orderDetails} to Ready`,
            })),
          provider,
          model,
        };
      }
      return {
        kind: 'propose_action',
        message,
        action: {
          type: 'update_order_status',
          orderId: order.id,
          customerName: order.customerName,
          garment: order.styleName || order.orderDetails,
          fromStatus: order.status,
          toStatus,
        },
        provider,
        model,
      };
    }

    if (type === 'book_fitting') {
      const matchedOrder = act.orderId
        ? snapshot.orders.find((o) => o.id === String(act.orderId))
        : undefined;
      const matchedCustomer = act.customerId
        ? snapshot.customers.find((c) => c.id === String(act.customerId))
        : matchedOrder?.customerId
          ? snapshot.customers.find((c) => c.id === matchedOrder.customerId)
          : undefined;
      const customerName =
        matchedCustomer?.fullName ||
        matchedOrder?.customerName ||
        String(act.customerName || '').trim();
      const date =
        typeof act.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(act.date.trim())
          ? act.date.trim()
          : snapshot.todayIso;
      const time =
        typeof act.time === 'string' && /^\d{2}:\d{2}$/.test(act.time.trim())
          ? act.time.trim()
          : '14:00';
      const title =
        typeof act.title === 'string' && act.title.trim()
          ? act.title.trim()
          : `Fitting — ${customerName || 'Client'}`;

      return {
        kind: 'propose_action',
        message,
        action: {
          type: 'book_fitting',
          orderId: matchedOrder?.id,
          customerId: matchedCustomer?.id,
          customerName: customerName || 'Walk-in Client',
          title,
          date,
          time,
        },
        provider,
        model,
      };
    }

    if (type === 'adjust_inventory') {
      const item = snapshot.inventory.find((i) => i.id === String(act.inventoryId || ''));
      const delta = Number(act.delta);
      if (!item || !Number.isFinite(delta) || delta === 0) {
        return {
          kind: 'clarify',
          message: 'Which stockroom material and quantity adjustment did you mean?',
          choices: snapshot.inventory.slice(0, 4).map((i) => ({
            label: i.itemName,
            sublabel: `Current: ${i.quantity} ${i.unit}`,
            followUpCommand: `Deduct 2 ${i.unit} from ${i.itemName}`,
          })),
          provider,
          model,
        };
      }
      const newQty = Math.max(0, parseFloat((item.quantity + delta).toFixed(2)));
      return {
        kind: 'propose_action',
        message,
        action: {
          type: 'adjust_inventory',
          inventoryId: item.id,
          itemName: item.itemName,
          unit: item.unit,
          delta,
          currentQty: item.quantity,
          newQty,
        },
        provider,
        model,
      };
    }
  }

  // Default: structured read-only answer
  const rawItems = Array.isArray(rawObj.items) ? rawObj.items : [];
  const items: AssistantAnswerItem[] = rawItems
    .filter((i): i is Record<string, unknown> => Boolean(i && typeof i === 'object'))
    .map((i) => ({
      label: String(i.label || '').trim(),
      sublabel: i.sublabel ? String(i.sublabel).trim() : undefined,
      value: i.value ? String(i.value).trim() : undefined,
      href:
        typeof i.href === 'string' && i.href.startsWith('/')
          ? i.href
          : undefined,
    }))
    .filter((i) => i.label.length > 0)
    .slice(0, 8);

  return {
    kind: 'answer',
    message,
    items: items.length > 0 ? items : undefined,
    provider,
    model,
  };
}

async function callGeminiAssistant(
  systemPrompt: string,
  command: string,
  model: string
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: command }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini request failed (${res.status}): ${errText.slice(0, 180)}`);
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Assistant returned an empty response.');
  return text;
}

async function callOpenAiAssistant(
  systemPrompt: string,
  command: string,
  model: string
): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is not configured on the server.');
  }
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: command },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(`OpenAI request failed (${res.status}).`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error('Assistant returned an empty response.');
  return text;
}

async function callAnthropicAssistant(
  systemPrompt: string,
  command: string,
  model: string
): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error('ANTHROPIC_API_KEY is not configured on the server.');
  }
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      temperature: 0.1,
      system: systemPrompt,
      messages: [{ role: 'user', content: command }],
    }),
  });
  if (!res.ok) {
    throw new Error(`Anthropic request failed (${res.status}).`);
  }
  const data = (await res.json()) as {
    content?: Array<{ type: string; text?: string }>;
  };
  const text = data.content?.find((c) => c.type === 'text')?.text;
  if (!text) throw new Error('Assistant returned an empty response.');
  return text;
}

export async function planWorkshopCommand(
  command: string,
  snapshot: AssistantShopSnapshot
): Promise<AssistantPlanResult> {
  const { provider, model } = resolveAssistantConfig();
  const systemPrompt = buildSystemPrompt(snapshot);

  const rawText =
    provider === 'openai'
      ? await callOpenAiAssistant(systemPrompt, command, model)
      : provider === 'anthropic'
        ? await callAnthropicAssistant(systemPrompt, command, model)
        : await callGeminiAssistant(systemPrompt, command, model);

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(stripJsonFences(rawText)) as Record<string, unknown>;
  } catch {
    return {
      kind: 'answer',
      message: rawText.slice(0, 400),
      provider,
      model,
    };
  }

  return validateAndHydrateAssistantPlan(parsed, snapshot, provider, model);
}
