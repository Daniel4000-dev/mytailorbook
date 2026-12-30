import type { OrderStatus, PaymentMethod, Priority } from '@/lib/types';

export type AiAssistantProviderId = 'gemini' | 'openai' | 'anthropic';

export interface AssistantCustomerContext {
  id: string;
  fullName: string;
  whatsappNumber: string;
  gender: 'male' | 'female';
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
  balanceDue: number;
  dueDate?: string;
}

export interface AssistantInventoryContext {
  id: string;
  itemName: string;
  quantity: number;
  unit: string;
  lowStockThreshold?: number;
}

export interface AssistantShopContext {
  shopId: string;
  shopName: string;
  currency: string;
  todayIso: string;
  customers: AssistantCustomerContext[];
  orders: AssistantOrderContext[];
  inventory: AssistantInventoryContext[];
}

export type ProposedAssistantAction =
  | {
      type: 'record_payment';
      orderId: string;
      customerName: string;
      orderLabel: string;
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
      styleName?: string;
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
      orderLabel: string;
      fromStatus: OrderStatus;
      toStatus: OrderStatus;
    }
  | {
      type: 'adjust_inventory';
      inventoryItemId: string;
      itemName: string;
      delta: number;
      unit: string;
      currentQuantity: number;
      newQuantity: number;
    }
  | {
      type: 'book_fitting';
      customerId?: string;
      customerName: string;
      orderId?: string;
      title: string;
      date: string; // YYYY-MM-DD
      time?: string; // HH:mm
    };

export type WorkshopAssistantPlan =
  | {
      kind: 'answer';
      message: string;
      provider: AiAssistantProviderId;
      model: string;
    }
  | {
      kind: 'clarify';
      message: string;
      suggestions: string[];
      provider: AiAssistantProviderId;
      model: string;
    }
  | {
      kind: 'propose_action';
      summary: string;
      action: ProposedAssistantAction;
      warnings?: string[];
      provider: AiAssistantProviderId;
      model: string;
    };
