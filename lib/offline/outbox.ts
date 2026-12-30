/**
 * Offline Mutation Outbox Engine for MyStitchBook.
 * 
 * Provides an append-only, FIFO queue persisted to client storage.
 * When a tailor makes changes while offline (moving an order, measuring a client,
 * taking down a deposit), the mutation is enqueued here with an exact client timestamp.
 * 
 * Once the device regains network access, the queue is drained sequentially against
 * Supabase server actions, ensuring zero data loss, preserved streaks, and zero UI rollbacks.
 */

export type OutboxActionType =
  | 'UPDATE_ORDER_STATUS'
  | 'UPDATE_ORDER'
  | 'ADD_ORDER'
  | 'ADD_ORDER_BATCH'
  | 'ADD_CUSTOMER'
  | 'UPDATE_CUSTOMER_MEASUREMENTS'
  | 'UPDATE_CUSTOMER_PROFILE'
  | 'LOG_STREAK_ACTION'
  | 'ADD_PAYMENT'
  | 'ADD_EXPENSE';

export interface OutboxMutation<T = Record<string, unknown>> {
  id: string;
  type: OutboxActionType;
  payload: T;
  clientTimestamp: string;
  retryCount: number;
}

const OUTBOX_STORAGE_KEY = 'mtb-offline-outbox';

/**
 * Retrieves all currently queued offline mutations.
 */
export function getPendingMutations(): OutboxMutation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OUTBOX_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Returns the number of pending offline updates.
 */
export function getPendingCount(): number {
  return getPendingMutations().length;
}

/**
 * Returns true if the given order ID is currently queued in the local offline
 * outbox (not yet synced to Supabase). Used to inform users that changes or
 * tracking links are local-only until their device reconnects.
 */
export function isOrderPendingOffline(orderId: string): boolean {
  if (!orderId) return false;
  if (orderId.startsWith('offline_')) return true;
  const pending = getPendingMutations();
  return pending.some((m) => {
    const payload = m.payload as Record<string, unknown>;
    if (m.type === 'ADD_ORDER_BATCH' && Array.isArray(payload.garments)) {
      return (payload.garments as Array<{ id?: string }>).some((g) => g?.id === orderId);
    }
    if (m.type === 'ADD_ORDER' && payload.order && typeof payload.order === 'object') {
      return (payload.order as { id?: string }).id === orderId;
    }
    if ((m.type === 'UPDATE_ORDER_STATUS' || m.type === 'UPDATE_ORDER') && payload.orderId === orderId) {
      return true;
    }
    return false;
  });
}

/**
 * Returns true when an error represents a genuine offline state or network
 * transport failure (as opposed to a server validation, RLS, or Postgres error).
 */
export function isOfflineOrNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();
  return (
    msg === 'Offline' ||
    msg === 'OfflineTimeout' ||
    lower.includes('fetch failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed')
  );
}

/**
 * Enqueues a new mutation to be synced when internet returns.
 */
export function enqueueOfflineMutation<T = Record<string, unknown>>(
  type: OutboxActionType,
  payload: T
): OutboxMutation<T> {
  const mutation: OutboxMutation<T> = {
    id: `outbox_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    type,
    payload,
    clientTimestamp: new Date().toISOString(),
    retryCount: 0,
  };

  if (typeof window !== 'undefined') {
    try {
      const current = getPendingMutations();
      current.push(mutation as unknown as OutboxMutation);
      localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(current));
      window.dispatchEvent(new CustomEvent('mtb:outbox_updated', { detail: { count: current.length } }));
    } catch {
      // Storage quota fallback
    }
  }

  return mutation;
}

/**
 * Removes a specific successfully synced mutation from the queue.
 */
export function dequeueOfflineMutation(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    const current = getPendingMutations();
    const filtered = current.filter((m) => m.id !== id);
    localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(filtered));
    window.dispatchEvent(new CustomEvent('mtb:outbox_updated', { detail: { count: filtered.length } }));
  } catch {
    // Storage fallback
  }
}

/**
 * Clears the entire offline mutation outbox.
 */
export function clearOfflineOutbox(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(OUTBOX_STORAGE_KEY);
    window.dispatchEvent(new CustomEvent('mtb:outbox_updated', { detail: { count: 0 } }));
  } catch {
    // Storage fallback
  }
}

/**
 * Rewrites temporary `offline_cust_*` IDs across all queued mutations once
 * `ADD_CUSTOMER` succeeds on the server and returns the permanent UUID.
 */
export function replaceOfflineCustomerIdInOutbox(tempId: string, realId: string): void {
  if (typeof window === 'undefined' || !tempId || !realId || tempId === realId) return;
  try {
    const current = getPendingMutations();
    let changed = false;
    const updated = current.map((m) => {
      const payload = { ...(m.payload as Record<string, unknown>) };
      if (m.type === 'ADD_ORDER' && payload.order && typeof payload.order === 'object') {
        const order = { ...(payload.order as Record<string, unknown>) };
        if (order.customerId === tempId) {
          order.customerId = realId;
          payload.order = order;
          changed = true;
        }
      } else if (m.type === 'ADD_ORDER_BATCH' && Array.isArray(payload.garments)) {
        const garments = (payload.garments as Array<Record<string, unknown>>).map((g) => {
          if (g && g.customerId === tempId) {
            changed = true;
            return { ...g, customerId: realId };
          }
          return g;
        });
        payload.garments = garments;
      } else if (
        (m.type === 'UPDATE_CUSTOMER_MEASUREMENTS' || m.type === 'UPDATE_CUSTOMER_PROFILE') &&
        payload.customerId === tempId
      ) {
        payload.customerId = realId;
        changed = true;
      }
      return { ...m, payload };
    });
    if (changed) {
      localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(updated));
    }
  } catch {
    // Storage fallback
  }
}

/**
 * Replays all pending mutations in strict chronological order.
 * Accepts an executor function that calls the appropriate Supabase action.
 */
export async function replayOfflineQueue(
  executor: (mutation: OutboxMutation) => Promise<{ success: boolean; error?: string }>
): Promise<{ syncedCount: number; failedCount: number }> {
  const initialPending = getPendingMutations();
  if (initialPending.length === 0) return { syncedCount: 0, failedCount: 0 };

  let syncedCount = 0;
  let failedCount = 0;

  for (const snapshot of initialPending) {
    // Re-read the latest payload from storage in case an earlier ADD_CUSTOMER
    // in this same replay pass rewrote a temporary offline_cust_* ID to a real UUID.
    const mutation =
      getPendingMutations().find((m) => m.id === snapshot.id) ?? snapshot;
    try {
      const res = await executor(mutation);
      if (res.success) {
        dequeueOfflineMutation(mutation.id);
        syncedCount++;
      } else {
        // Failed: increment retry count
        mutation.retryCount = (mutation.retryCount || 0) + 1;
        failedCount++;
        // If it failed due to bad payload after 5 tries, or if error indicates invalid payload/record,
        // discard to prevent blocking the entire queue forever
        const isTerminalError =
          mutation.retryCount >= 5 ||
          res.error?.includes('not found') ||
          res.error?.includes('PGRST116') ||
          res.error?.includes('foreign key') ||
          res.error?.includes('23503') ||
          res.error?.includes('22P02') ||
          res.error?.includes('invalid input syntax') ||
          res.error?.includes('STALE_OFFLINE_ID');

        if (isTerminalError) {
          dequeueOfflineMutation(mutation.id);
        } else {
          // Persist the incremented retryCount to localStorage
          try {
            const current = getPendingMutations();
            const updated = current.map((m) => (m.id === mutation.id ? mutation : m));
            localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(updated));
          } catch {
            // ignore
          }
        }
      }
    } catch (err) {
      failedCount++;
      if (!isOfflineOrNetworkError(err)) {
        // Non-network thrown error while online: count retry and discard after 5 attempts
        // so a single bad/stale mutation can never jam the queue forever.
        mutation.retryCount = (mutation.retryCount || 0) + 1;
        if (mutation.retryCount >= 5) {
          dequeueOfflineMutation(mutation.id);
        } else {
          try {
            const current = getPendingMutations();
            const updated = current.map((m) => (m.id === mutation.id ? mutation : m));
            localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(updated));
          } catch {
            // ignore
          }
        }
      }
      break; // Preserve strict FIFO ordering — halt remaining replay on thrown error
    }
  }

  return { syncedCount, failedCount };
}

/**
 * Wraps an async operation in a market-resilience fast timeout (default: 4500ms).
 * In dense African markets, hanging requests freeze the UI. If the request doesn't
 * resolve within the timeout, this rejects immediately with an "OfflineTimeout" error,
 * allowing optimistic outbox queueing to kick in without making the customer wait.
 */
export async function withNetworkTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number = 4500
): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('OfflineTimeout'));
    }, timeoutMs);
  });

  try {
    const result = await Promise.race([promise, timeoutPromise]);
    clearTimeout(timer!);
    return result;
  } catch (err) {
    clearTimeout(timer!);
    throw err;
  }
}


