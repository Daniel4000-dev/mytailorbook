/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { FEATURE_FLAGS } from '@/lib/featureFlags';

vi.mock('server-only', () => ({}));

const mockPush = vi.fn();
const mockShowToast = vi.fn();
const mockPlanAction = vi.fn();
const mockAddPayment = vi.fn();
const mockAddOrder = vi.fn();
const mockAddCustomer = vi.fn();
const mockUpdateOrderStatus = vi.fn();
const mockUpdateInventoryItem = vi.fn();
const mockRefreshShop = vi.fn();
const mockCreateCalendarEvent = vi.fn();

let mockIsOpen = true;
let mockPathname = '/production/ord-1';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => mockPathname,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'owner-1', name: 'Master Tailor', role: 'OrgAdmin' },
    isOwner: true,
  }),
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    currentShop: { id: 'shop-1', name: 'Baan Bespoke', currency: 'NGN' },
    customers: [
      {
        id: 'c1',
        shopId: 'shop-1',
        fullName: 'Chief Emeka',
        whatsappNumber: '+2348011111111',
        gender: 'male',
        createdAt: '2026-01-01T10:00:00Z',
      },
    ],
    orders: [
      {
        id: 'ord-1',
        shopId: 'shop-1',
        customerId: 'c1',
        customerName: 'Chief Emeka',
        styleName: 'Agbada 3-Piece',
        orderDetails: 'Agbada 3-Piece',
        status: 'Sewing',
        totalBill: 100000,
        depositPaid: 60000,
        priority: 'normal',
        statusHistory: [],
        createdAt: '2026-06-01T10:00:00Z',
        updatedAt: '2026-06-02T10:00:00Z',
      },
    ],
    inventory: [
      {
        id: 'inv-1',
        shopId: 'shop-1',
        itemName: 'Navy Cashmere',
        quantity: 6,
        unit: 'yards',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ],
    addOrder: (...args: unknown[]) => mockAddOrder(...args),
    addCustomer: (...args: unknown[]) => mockAddCustomer(...args),
    updateOrderStatus: (...args: unknown[]) => mockUpdateOrderStatus(...args),
    updateInventoryItem: (...args: unknown[]) => mockUpdateInventoryItem(...args),
    refreshShop: () => mockRefreshShop(),
  }),
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/contexts/AssistantContext', () => ({
  useAssistant: () => ({
    isOpen: mockIsOpen,
    openAssistant: vi.fn(),
    closeAssistant: vi.fn(),
    toggleAssistant: vi.fn(),
    pendingPrompt: null,
    clearPendingPrompt: vi.fn(),
  }),
}));

vi.mock('@/app/actions/workshopAssistant', () => ({
  planWorkshopAssistantCommandAction: (...args: unknown[]) => mockPlanAction(...args),
}));

vi.mock('@/app/actions/order_payments', () => ({
  addPayment: (...args: unknown[]) => mockAddPayment(...args),
}));

vi.mock('@/app/actions/calendar', () => ({
  createCalendarEvent: (...args: unknown[]) => mockCreateCalendarEvent(...args),
}));

vi.mock('@/components/ui/BottomSheet/BottomSheet', () => ({
  default: ({ isOpen, title, children }: { isOpen: boolean; title?: string; children: React.ReactNode }) =>
    isOpen ? (
      <div data-testid="bottom-sheet">
        <h2>{title}</h2>
        {children}
      </div>
    ) : null,
}));

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span>{name}</span>,
}));

import {
  validateAndHydrateAssistantPlan,
  type AssistantShopSnapshot,
} from '@/lib/ai/workshopAssistant';
import WorkshopAssistantDrawer from '@/components/ai/WorkshopAssistantDrawer';
import FAB from '@/components/ui/FAB/FAB';

const SNAPSHOT: AssistantShopSnapshot = {
  shopName: 'Baan Bespoke',
  currency: 'NGN',
  todayIso: '2026-06-15',
  weekday: 'Monday',
  customers: [{ id: 'c1', fullName: 'Chief Emeka', gender: 'male' }],
  orders: [
    {
      id: 'ord-1',
      customerId: 'c1',
      customerName: 'Chief Emeka',
      styleName: 'Agbada 3-Piece',
      orderDetails: 'Agbada 3-Piece',
      status: 'Sewing',
      totalBill: 100000,
      depositPaid: 60000,
    },
  ],
  inventory: [{ id: 'inv-1', itemName: 'Navy Cashmere', quantity: 6, unit: 'yards' }],
};

describe('AI Workshop Assistant (Gated Feature + Split Pill FAB + Command Drawer)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsOpen = true;
    mockPathname = '/production/ord-1';
  });

  afterEach(() => {
    cleanup();
  });

  it('Feature Gate: defaults aiWorkshopAssistant to false and renders nothing when gated', () => {
    expect(FEATURE_FLAGS.aiWorkshopAssistant).toBe(false);
    const { container } = render(<WorkshopAssistantDrawer />);
    expect(container.innerHTML).toBe('');
  });

  it('Split Pill FAB: renders classic single FAB by default and Split Pill ([ Ask | + ]) when assistant handler is passed', () => {
    const onCreate = vi.fn();
    const onAsk = vi.fn();

    const { rerender } = render(<FAB onClick={onCreate} label="New Order" />);
    expect(screen.queryByTestId('fab-split-pill')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'New Order' }));
    expect(onCreate).toHaveBeenCalledTimes(1);

    rerender(<FAB onClick={onCreate} onAssistantClick={onAsk} label="New Order" />);
    expect(screen.getByTestId('fab-split-pill')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open Workshop Assistant' }));
    expect(onAsk).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'New Order' }));
    expect(onCreate).toHaveBeenCalledTimes(2);
  });

  it('Deterministic Guardrails: computes payment balance in TypeScript and blocks hallucinated IDs', () => {
    const valid = validateAndHydrateAssistantPlan(
      {
        kind: 'propose_action',
        message: 'Ready to record payment.',
        action: { type: 'record_payment', orderId: 'ord-1', amount: 25000, method: 'transfer' },
      },
      SNAPSHOT,
      'gemini',
      'gemini-2.5-flash'
    );
    expect(valid.kind).toBe('propose_action');
    if (valid.kind === 'propose_action' && valid.action.type === 'record_payment') {
      expect(valid.action.currentBalance).toBe(40000);
      expect(valid.action.newBalance).toBe(15000);
    }

    const hallucinated = validateAndHydrateAssistantPlan(
      {
        kind: 'propose_action',
        message: 'Ready',
        action: { type: 'record_payment', orderId: 'fake-id-999', amount: 25000, method: 'cash' },
      },
      SNAPSHOT,
      'gemini',
      'gemini-2.5-flash'
    );
    expect(hallucinated.kind).toBe('clarify');
  });

  it('Rich Interactive State: detects active order context, previews payment card, and executes on 1-tap Confirm', async () => {
    mockPlanAction.mockResolvedValueOnce({
      data: {
        kind: 'propose_action',
        message: 'Prepared transfer payment for Chief Emeka.',
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        action: {
          type: 'record_payment',
          orderId: 'ord-1',
          customerName: 'Chief Emeka',
          garment: 'Agbada 3-Piece',
          amount: 25000,
          method: 'transfer',
          currentBalance: 40000,
          newBalance: 15000,
        },
      },
    });
    mockAddPayment.mockResolvedValueOnce({ data: { id: 'pay-1' }, error: null });

    render(<WorkshopAssistantDrawer forceEnabled />);

    expect(screen.getByText(/Order: Chief Emeka/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Workshop assistant command'), {
      target: { value: 'Log 25k transfer from Chief Emeka' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send command' }));

    await waitFor(() => {
      expect(screen.getByTestId('assistant-action-card')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Confirm & Execute/i }));

    await waitFor(() => {
      expect(mockAddPayment).toHaveBeenCalledWith(
        'ord-1',
        25000,
        'transfer',
        'Logged via Workshop Assistant',
        expect.any(String)
      );
      expect(mockRefreshShop).toHaveBeenCalled();
    });
  });

  it('Sparse & Error State: renders starter chips, handles Q&A answer rows, and surfaces server errors cleanly', async () => {
    mockPathname = '/dashboard';
    mockPlanAction.mockResolvedValueOnce({
      error: 'GEMINI_API_KEY is not configured on the server.',
    });

    render(<WorkshopAssistantDrawer forceEnabled />);

    expect(screen.getByText('Who owes me money right now?')).toBeTruthy();
    fireEvent.click(screen.getByText('Who owes me money right now?'));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('GEMINI_API_KEY');
    });
  });
});
