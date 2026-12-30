'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useToast } from '@/contexts/ToastContext';
import { useData } from '@/contexts/DataContext';
import {
  getPendingCount,
  replayOfflineQueue,
  replaceOfflineCustomerIdInOutbox,
  type OutboxMutation,
} from '@/lib/offline/outbox';
import {
  updateOrderStatusAction,
  updateOrderAction,
  addOrderAction,
  addOrderBatchAction,
  addCustomerAction,
  updateCustomerMeasurementsAction,
  updateCustomerProfileAction,
} from '@/app/actions';
import { addPayment } from '@/app/actions/order_payments';
import { addExpense } from '@/app/actions/expenses';
import { logStreakAction } from '@/lib/streakClient';
import { getPendingPhotos, removePendingPhoto } from '@/lib/offline/mediaStore';
import { createClient } from '@/lib/supabase/client';
import Symbol from '@/components/ui/Symbol/Symbol';
import styles from './OfflineSyncManager.module.css';

export default function OfflineSyncManager() {
  const { showToast } = useToast();
  const { refreshShop, activeBranchId, currentShop } = useData();
  const [isOnline, setIsOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const syncingRef = useRef(false);

  // Sync outbox queue & pending offline photos
  const triggerSync = useCallback(async () => {
    if (syncingRef.current || !navigator.onLine) return;
    const count = getPendingCount();
    let pendingPhotosCount = 0;
    try {
      const photos = await getPendingPhotos();
      pendingPhotosCount = photos.length;
    } catch {
      pendingPhotosCount = 0;
    }
    if (count === 0 && pendingPhotosCount === 0) return;

    syncingRef.current = true;
    setIsSyncing(true);

    if (count > 0) {
      showToast(`Back online! Syncing ${count} update${count > 1 ? 's' : ''} with your workshop...`, 'info');
    }

    const result = await replayOfflineQueue(async (mutation: OutboxMutation) => {
      try {
        const payload = mutation.payload as Record<string, any>;
        const shopId = payload.shopId || activeBranchId || currentShop?.id;

        switch (mutation.type) {
          case 'UPDATE_ORDER_STATUS': {
            if (typeof payload.orderId === 'string' && payload.orderId.startsWith('offline_')) {
              return { success: false, error: 'STALE_OFFLINE_ID' };
            }
            const res = await updateOrderStatusAction(
              payload.orderId,
              payload.newStatus,
              payload.changedBy,
              payload.changedByName,
              shopId
            );
            return { success: !res || !('error' in res), error: res && 'error' in res ? String((res as any).error) : undefined };
          }

          case 'UPDATE_ORDER': {
            if (typeof payload.orderId === 'string' && payload.orderId.startsWith('offline_')) {
              return { success: false, error: 'STALE_OFFLINE_ID' };
            }
            const res = await updateOrderAction(payload.orderId, payload.updates, shopId);
            return { success: !res || !('error' in res), error: res && 'error' in res ? String((res as any).error) : undefined };
          }

          case 'ADD_ORDER': {
            const res = await addOrderAction(shopId, payload.order);
            return { success: !res || !('error' in res), error: res && 'error' in res ? String((res as any).error) : undefined };
          }

          case 'ADD_ORDER_BATCH': {
            const res = await addOrderBatchAction(shopId, payload.garments);
            return { success: !res || !('error' in res), error: res && 'error' in res ? String((res as any).error) : undefined };
          }

          case 'ADD_EXPENSE': {
            await addExpense(payload.expense);
            return { success: true };
          }

          case 'ADD_CUSTOMER': {
            const orgId = payload.orgId || currentShop?.orgId || shopId;
            const res = await addCustomerAction(shopId, orgId, payload.customer);
            const hasError = Boolean(res && 'error' in res);
            if (!hasError && payload.offlineCustomerId && res && 'newCustomer' in res && (res as { newCustomer?: { id?: string } }).newCustomer?.id) {
              replaceOfflineCustomerIdInOutbox(
                String(payload.offlineCustomerId),
                String((res as { newCustomer: { id: string } }).newCustomer.id)
              );
            }
            return { success: !hasError, error: hasError ? String((res as any).error) : undefined };
          }

          case 'UPDATE_CUSTOMER_MEASUREMENTS': {
            const orgId = payload.orgId || currentShop?.orgId || shopId;
            const res = await updateCustomerMeasurementsAction(payload.customerId, payload.measurements, orgId);
            return { success: !res || !('error' in res), error: res && 'error' in res ? String((res as any).error) : undefined };
          }

          case 'UPDATE_CUSTOMER_PROFILE': {
            const orgId = payload.orgId || currentShop?.orgId || shopId;
            const res = await updateCustomerProfileAction(payload.customerId, payload.updates, orgId);
            return { success: !res || !('error' in res), error: res && 'error' in res ? String((res as any).error) : undefined };
          }

          case 'ADD_PAYMENT': {
            const res = await addPayment(
              payload.orderId,
              payload.amount,
              payload.method || 'cash',
              payload.note,
              payload.id
            );
            return { success: !res || !('error' in res), error: res && 'error' in res ? String((res as any).error) : undefined };
          }

          case 'LOG_STREAK_ACTION': {
            await logStreakAction(payload.action, payload.xpAmount, payload.details);
            // Non-critical gamification: when XP is disabled (returns null), treat as synced
            // so it never jams the offline sync queue on good networks.
            return { success: true };
          }

          default:
            return { success: true };
        }
      } catch (err: any) {
        return { success: false, error: String(err?.message || 'Replay failed') };
      }
    });

    // Also silently drain pending offline photos from IndexedDB
    try {
      const pendingPhotos = await getPendingPhotos();
      if (pendingPhotos.length > 0) {
        const supabase = createClient();
        for (const photo of pendingPhotos) {
          const path = `${photo.folder}/${photo.fileName}`;
          const { error: uploadErr } = await supabase.storage
            .from('fabrics')
            .upload(path, photo.blob, { cacheControl: '3600', upsert: true });

          if (!uploadErr) {
            const { data: { publicUrl } } = supabase.storage.from('fabrics').getPublicUrl(path);
            const targetShopId = activeBranchId || currentShop?.id;
            if (photo.entityId && !photo.entityId.startsWith('offline_') && targetShopId) {
              await updateOrderAction(photo.entityId, { [photo.field]: publicUrl }, targetShopId).catch(() => {});
            }
            await removePendingPhoto(photo.id);
          }
        }
      }
    } catch {
      // Background photo sync swallow
    }

    syncingRef.current = false;
    setIsSyncing(false);
    setPendingCount(getPendingCount());

    if (result.syncedCount > 0) {
      showToast('All updates synced! Your workshop is now up to date.', 'success');
      refreshShop?.();
    }
  }, [activeBranchId, currentShop?.id, currentShop?.orgId, refreshShop, showToast]);

  useEffect(() => {
    // Initial check (post-hydration so SSR and client initial render always match)
    setIsOnline(navigator.onLine);
    setPendingCount(getPendingCount());

    const handleOnline = () => {
      setIsOnline(true);
      triggerSync();
    };

    const handleOffline = () => {
      setIsOnline(false);
      showToast('Offline Mode: Changes will be saved to your phone and synced when reconnected.', 'info');
    };

    const handleOutboxUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<{ count: number }>;
      setPendingCount(customEvent.detail?.count ?? getPendingCount());
      if (navigator.onLine && !syncingRef.current) {
        triggerSync();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && navigator.onLine && !syncingRef.current) {
        triggerSync();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('mtb:outbox_updated', handleOutboxUpdate);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // If online on mount with lingering pending items, trigger drain
    if (navigator.onLine) {
      triggerSync();
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('mtb:outbox_updated', handleOutboxUpdate);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [triggerSync, showToast]);

  if (isOnline && pendingCount === 0 && !isSyncing) return null;

  return (
    <aside
      className={`${styles.syncPill} ${!isOnline ? styles.offlinePill : styles.syncingPill}`}
      aria-label="Offline sync status"
      role="status"
      aria-live="polite"
      onClick={() => {
        if (isOnline && !isSyncing) {
          triggerSync();
        }
      }}
      style={{ cursor: isOnline && !isSyncing ? 'pointer' : 'default', pointerEvents: 'auto' }}
      title={isOnline && !isSyncing ? 'Tap to retry sync now' : undefined}
    >
      <div className={styles.pillIcon}>
        {isSyncing ? (
          <Symbol name="sync" className={styles.spinIcon} size={15} />
        ) : !isOnline ? (
          <Symbol name="wifi_off" size={15} />
        ) : (
          <Symbol name="cloud_upload" size={15} />
        )}
      </div>
      <span className={styles.pillText}>
        {isSyncing
          ? `Syncing ${pendingCount} update${pendingCount === 1 ? '' : 's'}...`
          : !isOnline
            ? pendingCount > 0
              ? `Offline — ${pendingCount} update${pendingCount === 1 ? '' : 's'} saved on phone`
              : 'Working Offline (Saved locally)'
            : `${pendingCount} pending sync`}
      </span>
    </aside>
  );
}
