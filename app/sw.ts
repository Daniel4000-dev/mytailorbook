/// <reference lib="webworker" />
import { defaultCache } from "@serwist/next/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import {
  Serwist,
  CacheFirst,
  NetworkFirst,
  StaleWhileRevalidate,
  ExpirationPlugin,
  CacheableResponsePlugin,
} from "serwist";
import { APP_CONFIG } from "@/lib/config";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

function isAppShellRoute(pathname: string): boolean {
  return (
    pathname === '/dashboard' ||
    pathname === '/customers' ||
    pathname.startsWith('/customers/') ||
    pathname === '/production' ||
    pathname.startsWith('/production/') ||
    pathname === '/orders/new' ||
    pathname === '/fabrics' ||
    pathname === '/calendar' ||
    pathname === '/inventory' ||
    pathname === '/stock' ||
    pathname === '/notes' ||
    pathname === '/collections' ||
    pathname === '/reconciliation' ||
    pathname === '/reports' ||
    pathname === '/quotes' ||
    pathname === '/portfolio' ||
    pathname === '/catalogues' ||
    pathname.startsWith('/catalogues/') ||
    pathname === '/styles' ||
    pathname.startsWith('/styles/') ||
    pathname === '/notifications' ||
    pathname === '/settings' ||
    pathname.startsWith('/settings/')
  );
}

const imageRuntimeCache = [
  // 1. Supabase Storage User Uploads (avatars, fabric swatches, inspiration lookbooks)
  // CacheFirst provides the 0ms instant Instagram feed experience once loaded
  {
    matcher({ url }: { url: URL }) {
      return (
        url.hostname.includes('supabase.co') &&
        url.pathname.includes('/storage/v1/object/public/')
      );
    },
    handler: new CacheFirst({
      cacheName: 'supabase-storage-images',
      plugins: [
        new ExpirationPlugin({
          maxEntries: 200,
          maxAgeSeconds: 30 * 24 * 60 * 60, // 30 days
          purgeOnQuotaError: true,
        }),
        new CacheableResponsePlugin({
          statuses: [0, 200],
        }),
      ],
    }),
  },
  // 2. Next.js Optimized Images (/_next/image)
  {
    matcher({ url }: { url: URL }) {
      return url.pathname.startsWith('/_next/image');
    },
    handler: new StaleWhileRevalidate({
      cacheName: 'next-optimized-images',
      plugins: [
        new ExpirationPlugin({
          maxEntries: 150,
          maxAgeSeconds: 14 * 24 * 60 * 60, // 14 days
          purgeOnQuotaError: true,
        }),
        new CacheableResponsePlugin({
          statuses: [0, 200],
        }),
      ],
    }),
  },
  // 3. Static Local Image Assets & Icons
  {
    matcher({ request, url }: { request: Request; url: URL }) {
      return (
        request.destination === 'image' ||
        /\.(?:png|jpg|jpeg|svg|webp|avif|ico)$/i.test(url.pathname)
      );
    },
    handler: new StaleWhileRevalidate({
      cacheName: 'static-image-assets',
      plugins: [
        new ExpirationPlugin({
          maxEntries: 100,
          maxAgeSeconds: 30 * 24 * 60 * 60, // 30 days
          purgeOnQuotaError: true,
        }),
        new CacheableResponsePlugin({
          statuses: [0, 200],
        }),
      ],
    }),
  },
  // 4. App Shell & PWA Route Documents (all internal workshop routes)
  // Uses NetworkFirst with a fast 1.5s offline fallback so online deploys never serve stale HTML
  // while offline or slow-data opens load any visited workshop page from device cache.
  {
    matcher({ request, url }: { request: Request; url: URL }) {
      if (request.destination !== 'document') return false;
      return isAppShellRoute(url.pathname);
    },
    handler: new NetworkFirst({
      cacheName: 'app-shell-documents-v3',
      networkTimeoutSeconds: 1.5,
      plugins: [
        new ExpirationPlugin({
          maxEntries: 80,
          maxAgeSeconds: 14 * 24 * 60 * 60, // 14 days
          purgeOnQuotaError: true,
        }),
        new CacheableResponsePlugin({
          statuses: [200],
        }),
      ],
    }),
  },
  // 5. Internal App RSC Flight Payloads (0ms instant PWA & offline tab switching)
  // Static app route shells carry zero private shop data (all data lives in DataContext/IndexedDB),
  // so StaleWhileRevalidate serves cached tab payloads in <5ms while refreshing silently in background.
  {
    matcher({ request, url }: { request: Request; url: URL }) {
      if (request.headers.get('rsc') !== '1') return false;
      return isAppShellRoute(url.pathname);
    },
    handler: new StaleWhileRevalidate({
      cacheName: 'app-rsc-payloads-v1',
      plugins: [
        new ExpirationPlugin({
          maxEntries: 80,
          maxAgeSeconds: 7 * 24 * 60 * 60, // 7 days
          purgeOnQuotaError: true,
        }),
        new CacheableResponsePlugin({
          statuses: [200],
        }),
      ],
    }),
  },
];

// Only precache lightweight core icons during Service Worker `install`.
// Passing the full 350+ file `self.__SW_MANIFEST` (46 MB of blog images, marketing assets,
// 3D models, and route chunks) blocked the Service Worker in the `installing` state for
// 30-120s (or aborted installation if any single asset request failed), leaving
// `registration.active === null` and causing `pushManager.subscribe()` to fail.
// All pages, Next.js static chunks, CSS, fonts, and images are cached on-demand via `runtimeCaching`.
const lightweightPrecacheEntries = (self.__SW_MANIFEST || []).filter((entry) => {
  const url = typeof entry === 'string' ? entry : entry.url;
  if (!url) return false;
  return (
    url === '/icons/icon-192.png' ||
    url === '/icons/icon-512.png' ||
    url === '/apple-touch-icon.png'
  );
});

const serwist = new Serwist({
  precacheEntries: lightweightPrecacheEntries,
  // Immediately take control of the page when updated
  skipWaiting: true,
  // Take control of uncontrolled clients
  clientsClaim: true,
  // Accelerates navigation requests
  navigationPreload: true,
  // Optimized caching strategies with prioritized local image caching
  runtimeCaching: [...imageRuntimeCache, ...defaultCache],
});

serwist.addEventListeners();

// Purge legacy StaleWhileRevalidate HTML document cache on activation so clients
// immediately drop any stale Next.js build HTML that could trigger reload loops.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.delete('app-shell-documents').catch(() => false)
  );
});

// ── Web Push Notifications & App Icon Badging ──────────────────────

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload: {
    title?: string;
    body?: string;
    orderId?: string;
    url?: string;
    badgeCount?: number;
  };
  try {
    payload = event.data.json();
  } catch {
    return;
  }

  const title = payload.title || `${APP_CONFIG.name} Workshop`;
  const notificationOptions = {
    body: payload.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { orderId: payload.orderId, url: payload.url },
    vibrate: [80, 50, 80],
    silent: false,
    sound: '/sounds/shears_snip.wav',
  } as unknown as NotificationOptions;

  const promises: Promise<unknown>[] = [
    self.registration.showNotification(title, notificationOptions),
  ];

  // Update phone home screen icon badge count
  const nav = self.navigator as unknown as { setAppBadge?: (count?: number) => Promise<void> };
  if (nav && typeof nav.setAppBadge === 'function') {
    promises.push(nav.setAppBadge(payload.badgeCount ?? 1).catch(() => { }));
  }

  event.waitUntil(Promise.all(promises));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { orderId, url: dataUrl } = event.notification.data || {};
  const url = orderId ? `/production/${orderId}` : dataUrl || '/dashboard';

  // Clear home screen icon badge on notification tap
  const nav = self.navigator as unknown as { clearAppBadge?: () => Promise<void> };
  if (nav && typeof nav.clearAppBadge === 'function') {
    nav.clearAppBadge().catch(() => { });
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(url) && 'focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })
  );
});
